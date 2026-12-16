package main

import (
	"context"
	"crypto/ecdsa"
	"database/sql"
	"encoding/base64"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

var (
	errAccountMismatch = errors.New("Apple sign-in does not match the Dialent account")
	errAppleRevoke     = errors.New("could not revoke Sign in with Apple")
	errBillingDelete   = errors.New("could not request RevenueCat customer deletion")
	accountIDPattern   = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)
)

type appleRevocation struct {
	*appleVerifier
	team, keyID string
	key         *ecdsa.PrivateKey
}

func newAppleRevocation(apple *appleVerifier, team, keyID, encodedKey string) (*appleRevocation, error) {
	if team == "" && keyID == "" && encodedKey == "" {
		return nil, nil
	}
	if team == "" || keyID == "" {
		return nil, errors.New("configure APPLE_TEAM_ID and APPLE_KEY_ID for account deletion")
	}
	pem, err := base64.StdEncoding.DecodeString(encodedKey)
	if err != nil {
		return nil, errors.New("invalid APPLE_PRIVATE_KEY_BASE64 encoding")
	}
	key, err := jwt.ParseECPrivateKeyFromPEM(pem)
	if err != nil || key.Curve.Params().BitSize != 256 {
		return nil, errors.New("APPLE_PRIVATE_KEY_BASE64 must contain a Sign in with Apple P-256 key")
	}
	return &appleRevocation{apple, team, keyID, key}, nil
}

func (a *appleRevocation) revoke(ctx context.Context, code, subject string, now time.Time) error {
	secret := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.RegisteredClaims{
		Issuer: a.team, Subject: a.audience, Audience: jwt.ClaimStrings{appleIssuer},
		IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(5 * time.Minute)),
	})
	secret.Header["kid"] = a.keyID
	signed, err := secret.SignedString(a.key)
	if err != nil {
		return errAppleRevoke
	}
	post := func(path string, fields url.Values) (*http.Response, error) {
		fields.Set("client_id", a.audience)
		fields.Set("client_secret", signed)
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, appleIssuer+path, strings.NewReader(fields.Encode()))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		return a.client.Do(req)
	}
	response, err := post("/auth/token", url.Values{"code": {code}, "grant_type": {"authorization_code"}})
	if err != nil {
		return errAppleRevoke
	}
	var tokens struct {
		Identity string `json:"id_token"`
		Refresh  string `json:"refresh_token"`
	}
	decodeErr := decodeJSON(response.Body, 32<<10, &tokens)
	response.Body.Close()
	if response.StatusCode != http.StatusOK || decodeErr != nil || tokens.Refresh == "" {
		return errAppleRevoke
	}
	exchangedSubject, err := a.verify(ctx, tokens.Identity, "", now)
	if err != nil || !matches(subject, exchangedSubject) {
		return errAccountMismatch
	}
	response, err = post("/auth/revoke", url.Values{"token": {tokens.Refresh}, "token_type_hint": {"refresh_token"}})
	if err != nil {
		return errAppleRevoke
	}
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return errAppleRevoke
	}
	return nil
}

func (s *server) deleteAccount(w http.ResponseWriter, r *http.Request) {
	var body struct {
		appleProof
		Account string `json:"account_id"`
		Code    string `json:"authorization_code"`
	}
	if !readJSON(w, r, 24<<10, &body) {
		return
	}
	if !accountIDPattern.MatchString(body.Account) || body.Code == "" || len(body.Code) > 2048 {
		fail(w, http.StatusBadRequest, "invalid_account_deletion")
		return
	}
	now := s.now()
	subject, expires, ok := s.verifyProof(w, r, body.appleProof, now)
	if !ok {
		return
	}
	if s.revokeApple == nil || (s.config.revenueCatApp != "" && s.deleteBillingCustomer == nil) {
		fail(w, http.StatusServiceUnavailable, "account_deletion_unavailable")
		return
	}
	err := s.ledger.deleteAccount(r.Context(), body.Account, subject, body.Nonce, expires, now, func() error {
		if err := s.revokeApple(r.Context(), body.Code, subject, now); err != nil {
			return err
		}
		if s.deleteBillingCustomer != nil {
			return s.deleteBillingCustomer(r.Context(), body.Account)
		}
		return nil
	})
	switch {
	case err == nil:
		w.WriteHeader(http.StatusNoContent)
	case errors.Is(err, errReplay):
		fail(w, http.StatusUnauthorized, "invalid_apple_challenge")
	case errors.Is(err, errAccountMismatch):
		fail(w, http.StatusForbidden, "apple_account_mismatch")
	case errors.Is(err, errAppleRevoke), errors.Is(err, errBillingDelete):
		fail(w, http.StatusBadGateway, "account_deletion_provider_unavailable")
	default:
		s.internal(w, err)
	}
}

func (l *ledger) deleteAccount(ctx context.Context, account, subject, nonce string, expires, now time.Time, revoke func() error) error {
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := useAppleNonce(ctx, tx, nonce, expires, now); err != nil {
		return err
	}
	query := "SELECT apple_subject FROM accounts WHERE id=$1"
	if l.postgres {
		query += " FOR UPDATE"
	}
	var owner string
	if err := tx.QueryRowContext(ctx, query, account).Scan(&owner); errors.Is(err, sql.ErrNoRows) {
		// The requested account ID may already have been deleted on another device.
		return tx.Commit()
	} else if err != nil {
		return err
	}
	if !matches(owner, subject) {
		return errAccountMismatch
	}
	rows, err := tx.QueryContext(ctx, "SELECT id FROM purchases WHERE account=$1", account)
	if err != nil {
		return err
	}
	var transactions []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		transactions = append(transactions, digest(id))
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, id := range transactions {
		if _, err := tx.ExecContext(ctx, "INSERT INTO deleted_purchase_transactions VALUES ($1) ON CONFLICT (transaction_hash) DO NOTHING", id); err != nil {
			return err
		}
	}
	for _, table := range []string{"spend_grants", "spends", "grants", "purchases", "sessions"} {
		if _, err := tx.ExecContext(ctx, "DELETE FROM "+table+" WHERE account=$1", account); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM accounts WHERE id=$1", account); err != nil {
		return err
	}
	if err := revoke(); err != nil {
		return err
	}
	return tx.Commit()
}

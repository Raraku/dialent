package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const appleIssuer = "https://appleid.apple.com"

func randomToken() string {
	var value [32]byte
	_, _ = rand.Read(value[:])
	return base64.RawURLEncoding.EncodeToString(value[:])
}

func randomUUID() string {
	var value [16]byte
	_, _ = rand.Read(value[:])
	value[6] = value[6]&0x0f | 0x40
	value[8] = value[8]&0x3f | 0x80
	s := hex.EncodeToString(value[:])
	return s[:8] + "-" + s[8:12] + "-" + s[12:16] + "-" + s[16:20] + "-" + s[20:]
}

func digest(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

func matches(a, b string) bool { return hmac.Equal([]byte(digest(a)), []byte(digest(b))) }

type appleVerifier struct {
	audience string
	client   *http.Client
	mu       sync.Mutex
	keys     map[string]*rsa.PublicKey
	fetched  time.Time
}

func (a *appleVerifier) key(ctx context.Context, id string, now time.Time) (*rsa.PublicKey, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if key := a.keys[id]; key != nil && now.Sub(a.fetched) < time.Hour {
		return key, nil
	}
	if now.Sub(a.fetched) < time.Minute {
		return nil, errors.New("unknown Apple signing key")
	}
	a.fetched = now
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, appleIssuer+"/auth/keys", nil)
	if err != nil {
		return nil, err
	}
	resp, err := a.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, errors.New("could not get Apple signing keys")
	}
	var set struct {
		Keys []struct {
			ID   string `json:"kid"`
			Alg  string `json:"alg"`
			Type string `json:"kty"`
			Use  string `json:"use"`
			N    string `json:"n"`
			E    string `json:"e"`
		} `json:"keys"`
	}
	if err := decodeJSON(resp.Body, 128<<10, &set); err != nil {
		return nil, err
	}
	keys := make(map[string]*rsa.PublicKey)
	for _, entry := range set.Keys {
		if entry.Type != "RSA" || entry.Alg != "RS256" || entry.Use != "sig" {
			continue
		}
		n, nErr := base64.RawURLEncoding.DecodeString(entry.N)
		e, eErr := base64.RawURLEncoding.DecodeString(entry.E)
		exponent := new(big.Int).SetBytes(e).Int64()
		if nErr != nil || eErr != nil || len(n) < 256 || len(e) > 4 || exponent < 3 || exponent >= 1<<31 {
			continue
		}
		keys[entry.ID] = &rsa.PublicKey{N: new(big.Int).SetBytes(n), E: int(exponent)}
	}
	a.keys = keys
	if key := keys[id]; key != nil {
		return key, nil
	}
	return nil, errors.New("unknown Apple signing key")
}

func (a *appleVerifier) verify(ctx context.Context, token, nonce string, now time.Time) (string, error) {
	var claims struct {
		jwt.RegisteredClaims
		Nonce string `json:"nonce"`
	}
	_, err := jwt.ParseWithClaims(token, &claims, func(t *jwt.Token) (any, error) {
		id, ok := t.Header["kid"].(string)
		if !ok || id == "" || len(id) > 128 {
			return nil, errors.New("invalid Apple signing key ID")
		}
		return a.key(ctx, id, now)
	}, jwt.WithValidMethods([]string{"RS256"}), jwt.WithIssuer(appleIssuer), jwt.WithAudience(a.audience),
		jwt.WithExpirationRequired(), jwt.WithIssuedAt(), jwt.WithTimeFunc(func() time.Time { return now }))
	if err != nil || claims.Subject == "" || len(claims.Subject) > 255 || (nonce != "" && !matches(claims.Nonce, nonce)) {
		return "", errors.New("invalid Apple identity")
	}
	return claims.Subject, nil
}

func challengeSignature(secret, data string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(data))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (s *server) challenge(w http.ResponseWriter, _ *http.Request) {
	value := randomToken() + "." + strconv.FormatInt(s.now().Add(5*time.Minute).Unix(), 10)
	jsonResponse(w, http.StatusOK, struct {
		Nonce string `json:"nonce"`
	}{value + "." + challengeSignature(s.config.authSecret, value)})
}

type appleProof struct {
	Nonce    string `json:"nonce"`
	Identity string `json:"identity_token"`
}

func (s *server) verifyProof(w http.ResponseWriter, r *http.Request, proof appleProof, now time.Time) (string, time.Time, bool) {
	data, signature, ok := strings.Cut(proof.Nonce, ".")
	expRaw, signature, hasSignature := strings.Cut(signature, ".")
	exp, err := strconv.ParseInt(expRaw, 10, 64)
	expires := time.Unix(exp, 0)
	if !ok || !hasSignature || len(data) != 43 || err != nil || !now.Before(expires) ||
		!matches(signature, challengeSignature(s.config.authSecret, data+"."+expRaw)) {
		fail(w, http.StatusUnauthorized, "invalid_apple_challenge")
		return "", expires, false
	}
	subject, err := s.verifyApple(r.Context(), proof.Identity, digest(proof.Nonce), now)
	if err != nil {
		fail(w, http.StatusUnauthorized, "invalid_apple_identity")
		return "", expires, false
	}
	return subject, expires, true
}

func (s *server) signIn(w http.ResponseWriter, r *http.Request) {
	var body appleProof
	if !readJSON(w, r, 24<<10, &body) {
		return
	}
	now := s.now()
	subject, expires, ok := s.verifyProof(w, r, body, now)
	if !ok {
		return
	}
	account, token, err := s.ledger.signIn(r.Context(), subject, body.Nonce, expires, now, s.config.starterCredits)
	if errors.Is(err, errReplay) {
		fail(w, http.StatusUnauthorized, "invalid_apple_challenge")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, struct {
		Account string `json:"account_id"`
		Token   string `json:"token"`
	}{account, token})
}

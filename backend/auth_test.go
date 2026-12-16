package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type roundTripper func(*http.Request) (*http.Response, error)

func (rt roundTripper) RoundTrip(r *http.Request) (*http.Response, error) {
	return rt(r)
}

func TestAppleRevocationBindsAuthorizationCodeToAccount(t *testing.T) {
	appleKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	clientKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	const appID = "com.eriastudios.dialent"
	const owner = "apple-subject"
	const refresh = "fixture-refresh-token"
	identity := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.RegisteredClaims{
		Issuer: appleIssuer, Subject: owner, Audience: jwt.ClaimStrings{appID},
		ExpiresAt: jwt.NewNumericDate(now.Add(time.Minute)),
	})
	identity.Header["kid"] = "apple-key"
	token, err := identity.SignedString(appleKey)
	if err != nil {
		t.Fatal(err)
	}
	revocations := 0
	verifier := &appleVerifier{audience: appID, fetched: now, keys: map[string]*rsa.PublicKey{"apple-key": &appleKey.PublicKey}}
	verifier.client = &http.Client{Transport: roundTripper(func(r *http.Request) (*http.Response, error) {
		if r.Method != http.MethodPost || r.URL.Scheme+"://"+r.URL.Host != appleIssuer {
			t.Fatalf("unexpected Apple request: %s %s", r.Method, r.URL)
		}
		if err := r.ParseForm(); err != nil {
			t.Fatal(err)
		}
		claims := &jwt.RegisteredClaims{}
		secret, err := jwt.ParseWithClaims(r.Form.Get("client_secret"), claims, func(token *jwt.Token) (any, error) {
			if token.Header["kid"] != "key-id" {
				t.Fatal("wrong client key ID")
			}
			return &clientKey.PublicKey, nil
		}, jwt.WithValidMethods([]string{"ES256"}), jwt.WithIssuer("team-id"), jwt.WithSubject(appID), jwt.WithAudience(appleIssuer))
		if err != nil || !secret.Valid || r.Form.Get("client_id") != appID {
			t.Fatalf("invalid Apple client authorization: %v", err)
		}
		switch r.URL.Path {
		case "/auth/token":
			if r.Form.Get("code") != "fixture-code" || r.Form.Get("grant_type") != "authorization_code" {
				t.Fatal("missing authorization code exchange")
			}
			body, _ := json.Marshal(map[string]string{"id_token": token, "refresh_token": refresh})
			return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(string(body)))}, nil
		case "/auth/revoke":
			if r.Form.Get("token") != refresh || r.Form.Get("token_type_hint") != "refresh_token" {
				t.Fatal("revocation used the wrong token")
			}
			revocations++
			return &http.Response{StatusCode: http.StatusOK, Body: http.NoBody}, nil
		default:
			t.Fatalf("unexpected Apple endpoint: %s", r.URL.Path)
			return nil, nil
		}
	})}
	revocation := appleRevocation{verifier, "team-id", "key-id", clientKey}
	if err := revocation.revoke(context.Background(), "fixture-code", "other-user", now); !errors.Is(err, errAccountMismatch) || revocations != 0 {
		t.Fatalf("mismatched Apple user: error %v, revocations %d", err, revocations)
	}
	if err := revocation.revoke(context.Background(), "fixture-code", owner, now); err != nil || revocations != 1 {
		t.Fatalf("valid revocation: error %v, revocations %d", err, revocations)
	}
}

func TestAppleVerificationBindsAudienceNonceAndSignature(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	jwks, err := json.Marshal(map[string]any{"keys": []map[string]string{{
		"kid": "apple-key", "alg": "RS256", "kty": "RSA", "use": "sig",
		"n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()),
		"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes()),
	}}})
	if err != nil {
		t.Fatal(err)
	}
	app := "com.eriastudios.dialent"
	now := time.Now()
	nonce := digest("challenge")
	verifier := appleVerifier{audience: app, client: &http.Client{Transport: roundTripper(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != appleIssuer+"/auth/keys" {
			t.Fatalf("unexpected key URL: %s", r.URL)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(jwks)))}, nil
	})}}
	signed := func(iss, aud, nonce string, expires time.Time) string {
		t.Helper()
		id := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
			"iss": iss, "aud": aud, "nonce": nonce, "sub": "123",
			"iat": now.Add(-time.Minute).Unix(), "exp": expires.Unix(),
		})
		id.Header["kid"] = "apple-key"
		s, err := id.SignedString(key)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	expiry := now.Add(time.Minute)
	valid := signed(appleIssuer, app, nonce, expiry)
	if subject, err := verifier.verify(context.Background(), valid, nonce, now); err != nil || subject != "123" {
		t.Fatalf("valid identity: %q, %v", subject, err)
	}
	for _, token := range []string{
		signed(appleIssuer, "other-app", nonce, expiry),
		signed("https://example.test", app, nonce, expiry),
		signed(appleIssuer, app, digest("other-challenge"), expiry),
		signed(appleIssuer, app, nonce, now.Add(-time.Second)),
		valid[:strings.LastIndex(valid, ".")] + ".AA",
	} {
		if _, err := verifier.verify(context.Background(), token, nonce, now); err == nil {
			t.Fatal("invalid identity was accepted")
		}
	}
}

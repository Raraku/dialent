package main

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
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

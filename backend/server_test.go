package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type testProviders struct {
	failure bool
	calls   atomic.Int32
}

func (p *testProviders) complete(_ context.Context, input chatRequest) (*http.Response, error) {
	p.calls.Add(1)
	if p.failure {
		return nil, errors.New("offline")
	}
	mime := "application/json"
	body := `{"choices":[{"message":{"content":"Hello"}}]}`
	if input.Stream {
		mime = "text/event-stream"
		body = "data: {\"choices\":[{\"delta\":{\"content\":\"Hello\"}}]}\n\ndata: [DONE]\n\n"
	}
	return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {mime}}, Body: io.NopCloser(strings.NewReader(body))}, nil
}

func (p *testProviders) transcribe(_ context.Context, _ []byte) (string, error) {
	p.calls.Add(1)
	if p.failure {
		return "", errors.New("offline")
	}
	return "Hello", nil
}

func (p *testProviders) synthesize(_ context.Context, _ string) ([]byte, error) {
	p.calls.Add(1)
	if p.failure {
		return nil, errors.New("offline")
	}
	return []byte("audio"), nil
}

func testLedgerOpener(t *testing.T) func() (*ledger, error) {
	t.Helper()
	raw := os.Getenv("DIALENT_TEST_DATABASE_URL")
	if raw == "" {
		path := filepath.Join(t.TempDir(), "credits.db")
		return func() (*ledger, error) { return openLedger(path) }
	}
	dsn, err := url.Parse(raw)
	if err != nil || (dsn.Scheme != "postgres" && dsn.Scheme != "postgresql") {
		t.Fatal("DIALENT_TEST_DATABASE_URL must be a PostgreSQL URL")
	}
	admin, err := sql.Open("postgres", raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { admin.Close() })
	schema := "dialent_test_" + strings.ReplaceAll(randomUUID(), "-", "")
	if _, err := admin.Exec("CREATE SCHEMA " + schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec("DROP SCHEMA " + schema + " CASCADE"); err != nil {
			t.Error(err)
		}
	})
	query := dsn.Query()
	query.Set("search_path", schema)
	dsn.RawQuery = query.Encode()
	return func() (*ledger, error) { return openPostgres(dsn.String()) }
}

func newTestServer(t *testing.T) (*server, func() (*ledger, error)) {
	t.Helper()
	reopen := testLedgerOpener(t)
	l, err := reopen()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.db.Close() })
	p := &testProviders{}
	cfg := config{
		catalog: catalog{
			Models: []model{{"model", "Model", 3}}, STTCredits: 2, TTSCredits: 2, TTSCharacters: 500,
		},
		authSecret: "test challenge secret", starterCredits: 10,
		revenueCatApp: "app1", environment: "SANDBOX", webhookSecret: "test webhook secret",
		products: map[string]product{
			"sub":  {"sub", "subscription", 20},
			"pack": {"pack", "refill", 30},
		},
	}
	s := &server{config: cfg, ledger: l, now: time.Now, workers: make(chan struct{}, 24), llm: p, tts: p, stt: p,
		verifyApple: func(_ context.Context, token, nonce string, _ time.Time) (string, error) {
			if token != "apple-"+nonce {
				return "", errors.New("bad test identity")
			}
			return "apple-subject", nil
		},
	}
	return s, reopen
}

func request(h http.Handler, method, path, auth, id string, body []byte) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, bytes.NewReader(body))
	if auth != "" {
		req.Header.Set("Authorization", "Bearer "+auth)
	}
	if id != "" {
		req.Header.Set("X-Request-ID", id)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

type testIdentity struct {
	Account string `json:"account_id"`
	Token   string `json:"token"`
}

func testSignIn(t *testing.T, handler http.Handler) (testIdentity, []byte) {
	t.Helper()
	challenge := request(handler, "GET", "/v1/auth/challenge", "", "", nil)
	var result struct{ Nonce string }
	if err := json.Unmarshal(challenge.Body.Bytes(), &result); err != nil || result.Nonce == "" {
		t.Fatalf("challenge = %s, %v", challenge.Body, err)
	}
	signIn, _ := json.Marshal(map[string]string{"nonce": result.Nonce, "identity_token": "apple-" + digest(result.Nonce)})
	reply := request(handler, "POST", "/v1/auth/apple", "", "", signIn)
	var identity testIdentity
	if err := json.Unmarshal(reply.Body.Bytes(), &identity); err != nil || len(identity.Token) != 43 {
		t.Fatalf("sign in = %s, %v", reply.Body, err)
	}
	return identity, signIn
}

func expectBalance(t *testing.T, handler http.Handler, who testIdentity, want int) balance {
	t.Helper()
	reply := request(handler, "GET", "/v1/credits", who.Token, "", nil)
	var balance balance
	if err := json.Unmarshal(reply.Body.Bytes(), &balance); err != nil || reply.Code != 200 || balance.Total != want {
		t.Fatalf("balance: want %d, got %d %s (%v)", want, reply.Code, reply.Body, err)
	}
	return balance
}

func TestManagedServicesAndAccount(t *testing.T) {
	s, _ := newTestServer(t)
	h := s.routes()
	alice, apple := testSignIn(t, h)
	if replay := request(h, "POST", "/v1/auth/apple", "", "", apple); replay.Code != 401 {
		t.Fatalf("used nonce accepted: %d", replay.Code)
	}
	otherDevice, _ := testSignIn(t, h)
	if alice.Account != otherDevice.Account || alice.Token == otherDevice.Token {
		t.Fatal("Apple sign-in did not preserve the billing account")
	}
	expectBalance(t, h, otherDevice, 10)

	chat := []byte(`{"model":"model","messages":[{"role":"user","content":"Hi"}],"max_tokens":100,"stream":true}`)
	transcribe := pcmWave(16000, 1)
	tts, _ := json.Marshal(map[string]string{"text": strings.Repeat("é", 501)})
	cases := []struct {
		path string
		body []byte
		want int
	}{
		{"/v1/chat/completions", chat, 7},
		{"/v1/speech/transcriptions", transcribe, 5},
		{"/v1/speech/synthesis", tts, 1},
	}

	for _, c := range cases {
		if reply := request(h, "POST", c.path, "", randomUUID(), c.body); reply.Code != 401 {
			t.Fatalf("unauthenticated %s: %d", c.path, reply.Code)
		}
		id := randomUUID()
		reply := request(h, "POST", c.path, alice.Token, id, c.body)
		if reply.Code != 200 {
			t.Fatalf("%s: %d %s", c.path, reply.Code, reply.Body)
		}
		if c.path == "/v1/chat/completions" && !strings.Contains(reply.Body.String(), "data: [DONE]") {
			t.Fatalf("stream: %s", reply.Body)
		}
		expectBalance(t, h, alice, c.want)
		if replay := request(h, "POST", c.path, alice.Token, id, c.body); replay.Code != 409 {
			t.Fatalf("ignored managed replay: %d", replay.Code)
		}
	}
	if reply := request(h, "POST", "/v1/chat/completions", alice.Token, randomUUID(), chat); reply.Code != 402 {
		t.Fatalf("managed request with insufficient balance: %d", reply.Code)
	}
	if n := s.llm.(*testProviders).calls.Load(); n != 3 {
		t.Fatalf("provider called %d times", n)
	}
	if reply := request(h, "POST", "/v1/auth/sign-out", alice.Token, "", nil); reply.Code != 204 {
		t.Fatalf("sign out: %d", reply.Code)
	}
	if reply := request(h, "GET", "/v1/credits", alice.Token, "", nil); reply.Code != 401 {
		t.Fatalf("signed-out session still authorized: %d", reply.Code)
	}
	expectBalance(t, h, otherDevice, 1)
}

func TestAccountDeletionRevokesSessionsAndRemovesAssociatedLedger(t *testing.T) {
	s, _ := newTestServer(t)
	handler := s.routes()
	account, signIn := testSignIn(t, handler)
	secondSession, _ := testSignIn(t, handler)
	ctx := context.Background()
	event := purchaseEvent{ID: "first", Type: "NON_RENEWING_PURCHASE", Account: account.Account,
		Store: "APP_STORE", Environment: "SANDBOX", Transaction: "purchase-1", At: s.now().UnixMilli()}
	pack := product{ID: "pack", Kind: "refill", Credits: 30}
	if err := s.ledger.applyPurchase(ctx, event, pack); err != nil {
		t.Fatal(err)
	}
	if err := s.ledger.reserve(ctx, account.Account, "in-flight", "chat", 12, s.now()); err != nil {
		t.Fatal(err)
	}
	deleteWith := func(proof []byte) *httptest.ResponseRecorder {
		t.Helper()
		var payload map[string]string
		if err := json.Unmarshal(proof, &payload); err != nil {
			t.Fatal(err)
		}
		payload["account_id"] = account.Account
		payload["authorization_code"] = "fresh-apple-code"
		body, _ := json.Marshal(payload)
		return request(handler, "POST", "/v1/account/delete", "", "", body)
	}
	newProof := func() []byte {
		t.Helper()
		var challenge struct{ Nonce string }
		reply := request(handler, "GET", "/v1/auth/challenge", "", "", nil)
		if err := json.Unmarshal(reply.Body.Bytes(), &challenge); err != nil {
			t.Fatal(err)
		}
		proof, _ := json.Marshal(map[string]string{"nonce": challenge.Nonce, "identity_token": "apple-" + digest(challenge.Nonce)})
		return proof
	}
	revocations := 0
	s.revokeApple = func(_ context.Context, code, subject string, _ time.Time) error {
		if code != "fresh-apple-code" || subject != "apple-subject" {
			t.Fatal("unexpected Apple authorization")
		}
		revocations++
		return nil
	}
	s.deleteBillingCustomer = func(context.Context, string) error { return errBillingDelete }
	if reply := deleteWith(signIn); reply.Code != http.StatusUnauthorized {
		t.Fatalf("accepted used Proof: %d %s", reply.Code, reply.Body)
	}
	verifier := s.verifyApple
	s.verifyApple = func(context.Context, string, string, time.Time) (string, error) { return "different-subject", nil }
	if reply := deleteWith(newProof()); reply.Code != http.StatusForbidden {
		t.Fatalf("accepted wrong Apple user: %d %s", reply.Code, reply.Body)
	}
	s.verifyApple = verifier
	if reply := deleteWith(newProof()); reply.Code != http.StatusBadGateway {
		t.Fatalf("accepted failed processor deletion: %d %s", reply.Code, reply.Body)
	}
	expectBalance(t, handler, account, 28)
	s.deleteBillingCustomer = func(_ context.Context, id string) error {
		if id != account.Account {
			t.Fatal("unexpected billing customer")
		}
		return nil
	}
	if reply := deleteWith(newProof()); reply.Code != http.StatusNoContent {
		t.Fatalf("deletion: %d %s", reply.Code, reply.Body)
	}
	if reply := deleteWith(newProof()); reply.Code != http.StatusNoContent || revocations != 2 {
		t.Fatalf("retry after deletion: %d %s, %d revocations", reply.Code, reply.Body, revocations)
	}
	for _, session := range []testIdentity{account, secondSession} {
		if reply := request(handler, "GET", "/v1/credits", session.Token, "", nil); reply.Code != http.StatusUnauthorized {
			t.Fatalf("deleted session: %d %s", reply.Code, reply.Body)
		}
	}
	if err := s.ledger.settle(ctx, account.Account, "in-flight", false); err != nil {
		t.Fatal(err)
	}
	replacement, _ := testSignIn(t, handler)
	if replacement.Account == account.Account {
		t.Fatal("sign-in reused the deleted account")
	}
	event.ID, event.Account = "redelivered", replacement.Account
	if err := s.ledger.applyPurchase(ctx, event, pack); err != nil {
		t.Fatal(err)
	}
	expectBalance(t, handler, replacement, 10)
}

func TestRevenueCatGrantRenewalRefundOrderingAndFailure(t *testing.T) {
	s, reopen := newTestServer(t)
	h := s.routes()
	account, _ := testSignIn(t, h)
	now := s.now()
	event := purchaseEvent{ID: "initial", Type: "INITIAL_PURCHASE", App: "app1", Account: account.Account,
		Store: "APP_STORE", Environment: "SANDBOX", Product: "sub", Transaction: "tx1", At: now.UnixMilli()}
	send := func(e purchaseEvent, secret string, want int) {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"event": e})
		got := request(h, "POST", "/v1/webhooks/revenuecat", secret, "", body)
		if got.Code != want {
			t.Fatalf("webhook %s: %d %s", e.ID, got.Code, got.Body)
		}
	}
	send(event, "invalid", 401)
	foreign := event
	foreign.Environment = "PRODUCTION"
	send(foreign, s.config.webhookSecret, 200)
	foreign = event
	foreign.App = "other-app"
	send(foreign, s.config.webhookSecret, 200)
	expectBalance(t, h, account, 10)
	send(event, s.config.webhookSecret, 200)
	send(event, s.config.webhookSecret, 200)
	event.ID = "different-event-same-transaction"
	send(event, s.config.webhookSecret, 200)
	expectBalance(t, h, account, 30)
	refill := event
	refill.ID, refill.Type, refill.Product, refill.Transaction = "pack1", "NON_RENEWING_PURCHASE", "pack", "tx2"
	refund := refill
	refund.ID, refund.Type, refund.Reason, refund.At = "refund", "CANCELLATION", "CUSTOMER_SUPPORT", refill.At+2
	send(refund, s.config.webhookSecret, 200)
	send(refill, s.config.webhookSecret, 200)
	expectBalance(t, h, account, 30)
	refund.ID, refund.Type, refund.At = "refund-reversed", "REFUND_REVERSED", refund.At+1
	send(refund, s.config.webhookSecret, 200)
	expectBalance(t, h, account, 60)

	tts := []byte(`{"text":"hello"}`)
	s.tts.(*testProviders).failure = true
	if reply := request(h, "POST", "/v1/speech/synthesis", account.Token, randomUUID(), tts); reply.Code != 502 {
		t.Fatalf("unavailable provider: %d", reply.Code)
	}
	expectBalance(t, h, account, 60)
	s.tts.(*testProviders).failure = false
	request(h, "POST", "/v1/speech/synthesis", account.Token, randomUUID(), tts)
	if b := expectBalance(t, h, account, 58); b.Subscription != 20 || b.Refill != 30 || b.Starter != 8 {
		t.Fatalf("starter credits should spend first: %+v", b)
	}

	cancel := event
	cancel.ID, cancel.Type, cancel.Reason = "cancel", "CANCELLATION", "UNSUBSCRIBE"
	send(cancel, s.config.webhookSecret, 200)
	expectBalance(t, h, account, 58)
	s.now = func() time.Time { return now.Add(time.Hour) }
	expectBalance(t, h, account, 58)
	event.ID, event.Type, event.Transaction, event.At = "renewal", "RENEWAL", "tx3", s.now().UnixMilli()
	send(event, s.config.webhookSecret, 200)
	expectBalance(t, h, account, 78)

	reopened, err := reopen()
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.db.Close()
	if b, err := reopened.balance(context.Background(), account.Account); err != nil || b.Total != 78 {
		t.Fatalf("persisted balance = %+v, %v", b, err)
	}
}

func TestRevenueCatRoutesGrantsToTheMatchingEnvironment(t *testing.T) {
	sandbox, _ := newTestServer(t)
	production, _ := newTestServer(t)
	production.config.environment = "PRODUCTION"
	production.config.webhookSecret = "production webhook secret"

	for _, destination := range []*server{sandbox, production} {
		t.Run(destination.config.environment, func(t *testing.T) {
			h := destination.routes()
			account, _ := testSignIn(t, h)
			event := purchaseEvent{
				ID: "refill", Type: "NON_RENEWING_PURCHASE", App: "app1", Account: account.Account,
				Store: "APP_STORE", Product: "pack", Transaction: "purchase", At: destination.now().UnixMilli(),
			}
			send := func(environment, secret string, want int) {
				t.Helper()
				event.Environment = environment
				body, err := json.Marshal(map[string]any{"event": event})
				if err != nil {
					t.Fatal(err)
				}
				if reply := request(h, "POST", "/v1/webhooks/revenuecat", secret, "", body); reply.Code != want {
					t.Fatalf("%s webhook: %d %s", environment, reply.Code, reply.Body)
				}
			}
			other := production
			if destination == production {
				other = sandbox
			}
			send(destination.config.environment, other.config.webhookSecret, http.StatusUnauthorized)
			send(other.config.environment, destination.config.webhookSecret, http.StatusOK)
			expectBalance(t, h, account, 10)
			send(destination.config.environment, destination.config.webhookSecret, http.StatusOK)
			send(destination.config.environment, destination.config.webhookSecret, http.StatusOK)
			if actual := expectBalance(t, h, account, 40); actual.Refill != 30 {
				t.Fatalf("refill = %d", actual.Refill)
			}
		})
	}
}

func TestConcurrentSignInGrantsStarterCreditsOnce(t *testing.T) {
	s, _ := newTestServer(t)
	accounts := make(chan string, 12)
	var requests sync.WaitGroup
	now := time.Now()
	for range cap(accounts) {
		requests.Add(1)
		go func() {
			defer requests.Done()
			account, _, err := s.ledger.signIn(context.Background(), "same-subject", randomUUID(), now.Add(time.Minute), now, 10)
			if err != nil {
				t.Errorf("sign in: %v", err)
				return
			}
			accounts <- account
		}()
	}
	requests.Wait()
	close(accounts)
	first := <-accounts
	for account := range accounts {
		if account != first {
			t.Fatalf("multiple billing accounts for the same Apple subject")
		}
	}
	if b, err := s.ledger.balance(context.Background(), first); err != nil || b.Starter != 10 {
		t.Fatalf("starter balance = %+v, %v", b, err)
	}
}

func TestConcurrentSpendsDoNotOverdraw(t *testing.T) {
	s, _ := newTestServer(t)
	h := s.routes()
	account, _ := testSignIn(t, h)
	var paid atomic.Int32
	var requests sync.WaitGroup
	for range 20 {
		requests.Add(1)
		go func() {
			defer requests.Done()
			reply := request(h, "POST", "/v1/speech/synthesis", account.Token, randomUUID(), []byte(`{"text":"hello"}`))
			switch reply.Code {
			case 200:
				paid.Add(1)
			case 402, 429:
			default:
				t.Errorf("concurrent spend got %d %s", reply.Code, reply.Body)
			}
		}()
	}
	requests.Wait()
	if n := paid.Load(); n < 1 || n > 5 || s.tts.(*testProviders).calls.Load() != n {
		t.Fatalf("incorrect provider call count: paid %d", n)
	}
	expectBalance(t, h, account, 10-2*int(paid.Load()))
	bad := pcmWave(8000, 46)
	if reply := request(h, "POST", "/v1/speech/transcriptions", account.Token, randomUUID(), bad); reply.Code != 400 {
		t.Fatalf("invalid duration accepted: %d %s", reply.Code, reply.Body)
	}
}

func pcmWave(rate, seconds int) []byte {
	var out bytes.Buffer
	data := make([]byte, rate*2*seconds)
	fmt.Fprint(&out, "RIFF")
	binary.Write(&out, binary.LittleEndian, uint32(36+len(data)))
	fmt.Fprint(&out, "WAVEfmt ")
	for _, size := range []any{uint32(16), uint16(1), uint16(1), uint32(rate), uint32(rate * 2), uint16(2), uint16(16)} {
		binary.Write(&out, binary.LittleEndian, size)
	}
	fmt.Fprint(&out, "data")
	binary.Write(&out, binary.LittleEndian, uint32(len(data)))
	out.Write(data)
	return out.Bytes()
}

func TestManagedOpenRouterSpeech(t *testing.T) {
	s, _ := newTestServer(t)
	wav := pcmWave(16000, 1)
	validAudio := true
	provider := openRouter{
		key: "test-key", sttModel: "example/recognition", ttsModel: "example/voice-model", ttsVoice: "sample-voice",
		client: &http.Client{Transport: speechRoundTripper(func(req *http.Request) (*http.Response, error) {
			if req.URL.Host != "openrouter.ai" || req.Method != http.MethodPost || req.Header.Get("Authorization") != "Bearer test-key" {
				t.Fatalf("unexpected upstream request: %s %s", req.Method, req.URL)
			}
			var input struct {
				Model, Input, Voice string
				Format              string `json:"response_format"`
				Audio               struct {
					Data   []byte
					Format string
				} `json:"input_audio"`
			}
			if err := json.NewDecoder(req.Body).Decode(&input); err != nil {
				t.Fatal(err)
			}
			contentType, body := "application/json", `{"text":"Hello","usage":{"cost":0.01}}`
			switch req.URL.Path {
			case "/api/v1/audio/transcriptions":
				if input.Model != "example/recognition" || input.Audio.Format != "wav" || !bytes.Equal(input.Audio.Data, wav) {
					t.Fatalf("unexpected transcription payload: %+v", input)
				}
			case "/api/v1/audio/speech":
				if input.Model != "example/voice-model" || input.Voice != "sample-voice" || input.Format != "mp3" || input.Input != "Hello" {
					t.Fatalf("unexpected synthesis payload: %+v", input)
				}
				if validAudio {
					contentType, body = "audio/mpeg", "mp3 bytes"
				}
			default:
				t.Fatalf("unexpected upstream endpoint: %s", req.URL)
			}
			return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {contentType}}, Body: io.NopCloser(strings.NewReader(body))}, nil
		})},
	}
	s.stt, s.tts = provider, provider
	handler := s.routes()
	account, _ := testSignIn(t, handler)

	transcript := request(handler, "POST", "/v1/speech/transcriptions", account.Token, randomUUID(), wav)
	if transcript.Code != 200 || !strings.Contains(transcript.Body.String(), `"text":"Hello"`) {
		t.Fatalf("transcription response: %d %s", transcript.Code, transcript.Body)
	}
	input := []byte(`{"text":"Hello"}`)
	audio := request(handler, "POST", "/v1/speech/synthesis", account.Token, randomUUID(), input)
	if audio.Code != 200 || audio.Header().Get("Content-Type") != "audio/mpeg" || audio.Body.String() != "mp3 bytes" {
		t.Fatalf("synthesis response: %d %s", audio.Code, audio.Body)
	}
	expectBalance(t, handler, account, 6)

	validAudio = false
	invalid := request(handler, "POST", "/v1/speech/synthesis", account.Token, randomUUID(), input)
	if invalid.Code != http.StatusBadGateway {
		t.Fatalf("unexpected status for nonaudio reply: %d %s", invalid.Code, invalid.Body)
	}
	expectBalance(t, handler, account, 6)
}

type speechRoundTripper func(*http.Request) (*http.Response, error)

func (send speechRoundTripper) RoundTrip(request *http.Request) (*http.Response, error) {
	return send(request)
}

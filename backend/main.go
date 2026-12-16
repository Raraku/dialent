package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"
)

type model struct {
	ID      string `json:"id"`
	Label   string `json:"label"`
	Credits int    `json:"credits"`
}

type catalog struct {
	Models        []model   `json:"models"`
	Products      []product `json:"products"`
	STTCredits    int       `json:"stt_credits"`
	TTSCredits    int       `json:"tts_credits"`
	TTSCharacters int       `json:"tts_characters"`
}

type config struct {
	catalog                                               catalog
	products                                              map[string]product
	revenueCatApp, webhookSecret, environment, authSecret string
	starterCredits                                        int
}

type server struct {
	config                config
	ledger                *ledger
	verifyApple           func(context.Context, string, string, time.Time) (string, error)
	revokeApple           func(context.Context, string, string, time.Time) error
	deleteBillingCustomer func(context.Context, string) error
	now                   func() time.Time
	llm                   chatProvider
	stt                   transcriptionProvider
	tts                   synthesisProvider
	workers               chan struct{}
}

func environment(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

func loadConfig() (config, error) {
	c := config{
		authSecret:    os.Getenv("AUTH_SECRET"),
		revenueCatApp: os.Getenv("REVENUECAT_APP_ID"),
		webhookSecret: os.Getenv("REVENUECAT_WEBHOOK_SECRET"),
		environment:   environment("REVENUECAT_ENVIRONMENT", "PRODUCTION"),
		catalog:       catalog{Models: []model{}, Products: []product{}, TTSCharacters: 500},
		products:      make(map[string]product),
	}
	if len(c.authSecret) < 32 {
		return c, errors.New("AUTH_SECRET must contain at least 32 characters")
	}
	if c.environment != "PRODUCTION" && c.environment != "SANDBOX" {
		return c, errors.New("REVENUECAT_ENVIRONMENT must be PRODUCTION or SANDBOX")
	}
	var err error
	c.starterCredits, err = creditRate("STARTER_CREDITS", "0", 0, 1000000)
	if err != nil {
		return c, err
	}
	if os.Getenv("OPENROUTER_API_KEY") != "" {
		for _, item := range []struct{ id, label, env, defaultRate string }{
			{"anthropic/claude-haiku-4.5", "Claude Haiku 4.5", "HAIKU_CREDITS", "3"},
			{"google/gemma-4-31b-it", "Gemma 4 31B", "GEMMA_CREDITS", "1"},
			{"anthropic/claude-sonnet-4.6", "Claude Sonnet 4.6", "SONNET_CREDITS", "8"},
		} {
			rate, err := creditRate(item.env, item.defaultRate, 1, 10000)
			if err != nil {
				return c, err
			}
			c.catalog.Models = append(c.catalog.Models, model{item.id, item.label, rate})
		}
		c.catalog.STTCredits, err = creditRate("STT_CREDITS", "2", 0, 10000)
		if err != nil {
			return c, err
		}
		c.catalog.TTSCredits, err = creditRate("TTS_CREDITS", "2", 0, 10000)
		if err != nil {
			return c, err
		}
	}
	if raw := os.Getenv("REVENUECAT_PRODUCTS"); raw != "" {
		if err := json.Unmarshal([]byte(raw), &c.catalog.Products); err != nil || c.catalog.Products == nil {
			return c, errors.New("REVENUECAT_PRODUCTS must be an array of products")
		}
	}
	if len(c.catalog.Products) > 0 && (c.revenueCatApp == "" || len(c.webhookSecret) < 32) {
		return c, errors.New("configure REVENUECAT_APP_ID and a REVENUECAT_WEBHOOK_SECRET of at least 32 characters")
	}
	for _, p := range c.catalog.Products {
		if p.ID == "" || len(p.ID) > 150 || p.Credits < 1 || p.Credits > 1000000 ||
			(p.Kind != "subscription" && p.Kind != "refill") {
			return c, errors.New("invalid RevenueCat product")
		}
		if _, exists := c.products[p.ID]; exists {
			return c, errors.New("duplicate RevenueCat product")
		}
		c.products[p.ID] = p
	}
	return c, nil
}

func creditRate(name, fallback string, min, max int) (int, error) {
	value, err := strconv.Atoi(environment(name, fallback))
	if err != nil || value < min || value > max {
		return 0, fmt.Errorf("invalid %s", name)
	}
	return value, nil
}

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	cfg, err := loadConfig()
	if err != nil {
		return err
	}
	var ledger *ledger
	if dsn := strings.TrimSpace(os.Getenv("DATABASE_URL")); dsn != "" {
		ledger, err = openPostgres(dsn)
	} else {
		ledger, err = openLedger(environment("DATABASE_PATH", "repartee.db"))
	}
	if err != nil {
		return err
	}
	defer ledger.db.Close()
	if err := ledger.markInterruptedSpends(time.Now()); err != nil {
		return err
	}
	client := &http.Client{
		Timeout:       75 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	apple := &appleVerifier{audience: environment("APPLE_CLIENT_ID", "com.eriastudios.dialent"),
		client: &http.Client{Timeout: 5 * time.Second, CheckRedirect: client.CheckRedirect}}
	revocation, err := newAppleRevocation(apple, os.Getenv("APPLE_TEAM_ID"), os.Getenv("APPLE_KEY_ID"), os.Getenv("APPLE_PRIVATE_KEY_BASE64"))
	if err != nil {
		return err
	}
	ttsModel := environment("OPENROUTER_TTS_MODEL", "hexgrad/kokoro-82m")
	ttsVoice := strings.TrimSpace(os.Getenv("OPENROUTER_TTS_VOICE"))
	if ttsVoice == "" && ttsModel == "hexgrad/kokoro-82m" {
		ttsVoice = "af_alloy"
	}
	provider := openRouter{
		client: client, key: os.Getenv("OPENROUTER_API_KEY"),
		sttModel: environment("OPENROUTER_STT_MODEL", "openai/whisper-large-v3-turbo"),
		ttsModel: ttsModel, ttsVoice: ttsVoice,
	}
	app := &server{
		config: cfg, ledger: ledger, verifyApple: apple.verify, now: time.Now, workers: make(chan struct{}, 24),
		llm: provider, stt: provider, tts: provider,
	}
	if revocation != nil {
		app.revokeApple = revocation.revoke
	}
	if key := os.Getenv("REVENUECAT_SECRET_API_KEY"); key != "" {
		app.deleteBillingCustomer = revenueCatDeletion(apple.client, key)
	}
	srv := &http.Server{
		Addr: environment("LISTEN_ADDR", "127.0.0.1:8080"), Handler: app.routes(),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 40 * time.Second, WriteTimeout: 110 * time.Second, IdleTimeout: 60 * time.Second,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	done := make(chan error, 1)
	go func() { done <- srv.ListenAndServe() }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 80*time.Second)
		defer cancel()
		return srv.Shutdown(shutdown)
	}
}

type accountHandler func(http.ResponseWriter, *http.Request, string)

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.health)
	mux.HandleFunc("GET /v1/catalog", func(w http.ResponseWriter, _ *http.Request) { jsonResponse(w, http.StatusOK, s.config.catalog) })
	mux.HandleFunc("GET /v1/auth/challenge", s.challenge)
	mux.HandleFunc("POST /v1/auth/apple", s.signIn)
	mux.HandleFunc("POST /v1/auth/sign-out", s.authorized(s.signOut))
	mux.HandleFunc("POST /v1/account/delete", s.deleteAccount)
	mux.HandleFunc("GET /v1/credits", s.authorized(s.credits))
	mux.HandleFunc("POST /v1/webhooks/revenuecat", s.revenueCat)
	mux.HandleFunc("POST /v1/chat/completions", s.authorized(s.chat))
	mux.HandleFunc("POST /v1/speech/transcriptions", s.authorized(s.transcribe))
	mux.HandleFunc("POST /v1/speech/synthesis", s.authorized(s.synthesize))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		mux.ServeHTTP(w, r)
	})
}

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := s.ledger.db.PingContext(ctx); err != nil {
		fail(w, http.StatusServiceUnavailable, "database_unavailable")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func bearer(r *http.Request) string {
	value, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	return value
}

func (s *server) authorized(next accountHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := bearer(r)
		if len(token) != 43 {
			fail(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		account, err := s.ledger.authenticate(r.Context(), token, s.now())
		if errors.Is(err, sql.ErrNoRows) {
			fail(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		if err != nil {
			s.internal(w, err)
			return
		}
		next(w, r, account)
	}
}

func (s *server) signOut(w http.ResponseWriter, r *http.Request, _ string) {
	if _, err := s.ledger.db.ExecContext(r.Context(), "DELETE FROM sessions WHERE token_hash=$1", digest(bearer(r))); err != nil {
		s.internal(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) credits(w http.ResponseWriter, r *http.Request, account string) {
	value, err := s.ledger.balance(r.Context(), account)
	if err != nil {
		s.internal(w, err)
		return
	}
	jsonResponse(w, http.StatusOK, value)
}

func (s *server) internal(w http.ResponseWriter, err error) {
	log.Printf("backend: %v", err)
	fail(w, http.StatusInternalServerError, "unavailable")
}

func fail(w http.ResponseWriter, status int, code string) {
	jsonResponse(w, status, map[string]any{"error": map[string]string{"code": code}})
}

func jsonResponse(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func readJSON(w http.ResponseWriter, r *http.Request, limit int64, into any) bool {
	if err := decodeJSON(http.MaxBytesReader(w, r.Body, limit), limit+1, into); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			fail(w, http.StatusRequestEntityTooLarge, "payload_too_large")
		} else {
			fail(w, http.StatusBadRequest, "invalid_request")
		}
		return false
	}
	return true
}

func decodeJSON(r io.Reader, limit int64, into any) error {
	data, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err != nil {
		return err
	}
	if int64(len(data)) > limit {
		return errors.New("response too large")
	}
	return json.Unmarshal(data, into)
}

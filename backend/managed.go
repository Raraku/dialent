package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const maxProviderOutput = 4 << 20
const maxWAV = 44 + 96_000*2*45

var requestID = regexp.MustCompile(`^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$`)

type chatRequest struct {
	Model             string        `json:"model"`
	Messages          []chatMessage `json:"messages"`
	MaxTokens         int           `json:"max_tokens"`
	Stream            bool          `json:"stream"`
	Tools             []chatTool    `json:"tools,omitempty"`
	ToolChoice        *chatTool     `json:"tool_choice,omitempty"`
	ParallelToolCalls *bool         `json:"parallel_tool_calls,omitempty"`
}

type chatMessage struct {
	Role       string            `json:"role"`
	Content    *string           `json:"content"`
	ToolCalls  []json.RawMessage `json:"tool_calls,omitempty"`
	ToolCallID string            `json:"tool_call_id,omitempty"`
}

type chatTool struct {
	Type     string `json:"type"`
	Function struct {
		Name        string          `json:"name"`
		Description string          `json:"description,omitempty"`
		Parameters  json.RawMessage `json:"parameters,omitempty"`
	} `json:"function"`
}

type chatProvider interface {
	complete(context.Context, chatRequest) (*http.Response, error)
}

type transcriptionProvider interface {
	transcribe(context.Context, []byte) (string, error)
}

type synthesisProvider interface {
	synthesize(context.Context, string) ([]byte, error)
}

func (s *server) managed(w http.ResponseWriter, r *http.Request, account, feature string, cost int, run func(context.Context) bool) {
	id := strings.ToLower(r.Header.Get("X-Request-ID"))
	if !requestID.MatchString(id) {
		fail(w, http.StatusBadRequest, "invalid_request_id")
		return
	}
	select {
	case s.workers <- struct{}{}:
		defer func() { <-s.workers }()
	default:
		fail(w, http.StatusTooManyRequests, "busy")
		return
	}
	err := s.ledger.reserve(r.Context(), account, id, feature, cost, s.now())
	switch {
	case errors.Is(err, errCredits):
		fail(w, http.StatusPaymentRequired, "insufficient_credits")
	case errors.Is(err, errReplay):
		fail(w, http.StatusConflict, "duplicate_request")
	case errors.Is(err, errBusy):
		fail(w, http.StatusTooManyRequests, "busy")
	case err != nil:
		s.internal(w, err)
	default:
		ctx, cancel := context.WithTimeout(r.Context(), 55*time.Second)
		defer cancel()
		used := run(ctx)
		settle, finish := context.WithTimeout(context.Background(), 5*time.Second)
		defer finish()
		if err := s.ledger.settle(settle, account, id, used); err != nil {
			log.Printf("settle managed request %s: %v", id, err)
		}
	}
}

func (s *server) chat(w http.ResponseWriter, r *http.Request, account string) {
	var input struct {
		chatRequest
		MaxCompletionTokens int `json:"max_completion_tokens"`
	}
	if !readJSON(w, r, 96<<10, &input) {
		return
	}
	request := input.chatRequest
	if request.MaxTokens == 0 {
		request.MaxTokens = input.MaxCompletionTokens
	}
	i := slices.IndexFunc(s.config.catalog.Models, func(m model) bool { return m.ID == request.Model })
	if i < 0 {
		fail(w, http.StatusNotFound, "model_not_found")
		return
	}
	if !validChat(request) {
		fail(w, http.StatusBadRequest, "invalid_chat_request")
		return
	}
	s.managed(w, r, account, "llm:"+request.Model, s.config.catalog.Models[i].Credits, func(ctx context.Context) bool {
		resp, err := s.llm.complete(ctx, request)
		if err != nil {
			providerFailure(w, err)
			return false
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			providerFailure(w, upstreamStatus(resp.StatusCode))
			return false
		}
		mimeType, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
		if mimeType == "text/event-stream" && request.Stream {
			return relaySSE(w, resp.Body)
		}
		payload, err := readBounded(resp.Body, maxProviderOutput)
		if err != nil || !usableCompletion(payload, false) {
			fail(w, http.StatusBadGateway, "provider_unavailable")
			return false
		}
		w.Header().Set("Content-Type", "application/json")
		_, err = w.Write(payload)
		return err == nil
	})
}

func validChat(r chatRequest) bool {
	if len(r.Messages) < 1 || len(r.Messages) > 128 || r.MaxTokens < 1 || r.MaxTokens > 16384 || len(r.Tools) > 3 {
		return false
	}
	for _, msg := range r.Messages {
		if !slices.Contains([]string{"system", "user", "assistant", "tool"}, msg.Role) {
			return false
		}
		if msg.Role != "assistant" && len(msg.ToolCalls) != 0 {
			return false
		}
	}
	validTool := func(tool chatTool) bool {
		return tool.Type == "function" && slices.Contains([]string{"save_context", "web_search", "import_web_context"}, tool.Function.Name)
	}
	for _, tool := range r.Tools {
		if !validTool(tool) {
			return false
		}
	}
	return r.ToolChoice == nil || validTool(*r.ToolChoice)
}

func usableCompletion(data []byte, stream bool) bool {
	type message struct {
		Content json.RawMessage   `json:"content"`
		Tools   []json.RawMessage `json:"tool_calls"`
		Refusal string            `json:"refusal"`
	}
	var response struct {
		Error   json.RawMessage `json:"error"`
		Choices []struct {
			Message message `json:"message"`
			Delta   message `json:"delta"`
		} `json:"choices"`
	}
	if json.Unmarshal(data, &response) != nil || (len(response.Error) != 0 && string(response.Error) != "null") {
		return false
	}
	for _, choice := range response.Choices {
		msg := choice.Message
		if stream {
			msg = choice.Delta
		}
		if len(msg.Tools) > 0 || msg.Refusal != "" {
			return true
		}
		switch string(msg.Content) {
		case "", "null", "[]", "\"\"":
		default:
			return true
		}
	}
	return false
}

func relaySSE(w http.ResponseWriter, upstream io.Reader) bool {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("X-Accel-Buffering", "no")
	controller := http.NewResponseController(w)
	scanner := bufio.NewScanner(io.LimitReader(upstream, maxProviderOutput))
	scanner.Buffer(make([]byte, 4096), 256<<10)
	used := false
	var data []byte
	for scanner.Scan() {
		line := scanner.Bytes()
		if value, found := bytes.CutPrefix(line, []byte("data:")); found {
			if len(data)+len(value) > 256<<10 {
				break
			}
			data = append(data, bytes.TrimSpace(value)...)
			data = append(data, '\n')
		}
		if _, err := w.Write(append(append([]byte(nil), line...), '\n')); err != nil {
			break
		}
		if len(line) == 0 || bytes.HasPrefix(line, []byte(":")) {
			if err := controller.Flush(); err != nil {
				break
			}
		}
		if len(line) == 0 {
			if bytes.Equal(bytes.TrimSpace(data), []byte("[DONE]")) {
				return used
			}
			used = used || usableCompletion(data, true)
			data = data[:0]
		}
	}
	return used
}

func (s *server) transcribe(w http.ResponseWriter, r *http.Request, account string) {
	if s.config.catalog.STTCredits == 0 {
		fail(w, http.StatusServiceUnavailable, "provider_unavailable")
		return
	}
	wav, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxWAV))
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		fail(w, http.StatusRequestEntityTooLarge, "payload_too_large")
		return
	}
	if err != nil || !validWAV(wav) {
		fail(w, http.StatusBadRequest, "invalid_audio")
		return
	}
	s.managed(w, r, account, "stt", s.config.catalog.STTCredits, func(ctx context.Context) bool {
		result, err := s.stt.transcribe(ctx, wav)
		if err != nil {
			providerFailure(w, err)
			return false
		}
		jsonResponse(w, http.StatusOK, map[string]string{"text": result})
		return strings.TrimSpace(result) != ""
	})
}

func validWAV(data []byte) bool {
	if len(data) < 46 || string(data[0:4]) != "RIFF" || string(data[8:16]) != "WAVEfmt " || string(data[36:40]) != "data" {
		return false
	}
	u16 := binary.LittleEndian.Uint16
	u32 := binary.LittleEndian.Uint32
	size := len(data) - 44
	rate := u32(data[24:])
	return u32(data[4:]) == uint32(len(data)-8) && u32(data[16:]) == 16 && u16(data[20:]) == 1 &&
		u16(data[22:]) == 1 && u32(data[28:]) == rate*2 && u16(data[32:]) == 2 && u16(data[34:]) == 16 &&
		u32(data[40:]) == uint32(size) && size%2 == 0 && rate >= 8000 && rate <= 96000 && size <= int(rate)*2*45
}

func (s *server) synthesize(w http.ResponseWriter, r *http.Request, account string) {
	if s.config.catalog.TTSCredits == 0 {
		fail(w, http.StatusServiceUnavailable, "provider_unavailable")
		return
	}
	var request struct {
		Text string `json:"text"`
	}
	if !readJSON(w, r, 64<<10, &request) {
		return
	}
	size := utf8.RuneCountInString(request.Text)
	if strings.TrimSpace(request.Text) == "" || size > 5000 {
		fail(w, http.StatusBadRequest, "invalid_text")
		return
	}
	units := (size + s.config.catalog.TTSCharacters - 1) / s.config.catalog.TTSCharacters
	s.managed(w, r, account, "tts", units*s.config.catalog.TTSCredits, func(ctx context.Context) bool {
		audio, err := s.tts.synthesize(ctx, request.Text)
		if err != nil {
			providerFailure(w, err)
			return false
		}
		w.Header().Set("Content-Type", "audio/mpeg")
		_, err = w.Write(audio)
		return err == nil
	})
}

type upstreamStatus int

func (s upstreamStatus) Error() string { return "upstream rejected request" }

func providerFailure(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		fail(w, http.StatusGatewayTimeout, "provider_timeout")
	case errors.Is(err, upstreamStatus(429)):
		fail(w, http.StatusTooManyRequests, "rate_limit_exceeded")
	default:
		fail(w, http.StatusBadGateway, "provider_unavailable")
	}
}

func readBounded(r io.Reader, limit int64) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err == nil && int64(len(data)) > limit {
		err = errors.New("response too large")
	}
	return data, err
}

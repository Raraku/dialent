package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"mime"
	"net/http"
)

const openRouterURL = "https://openrouter.ai/api/v1"

type openRouter struct {
	client             *http.Client
	key                string
	sttModel           string
	ttsModel, ttsVoice string
}

func (p openRouter) complete(ctx context.Context, input chatRequest) (*http.Response, error) {
	return p.post(ctx, "/chat/completions", input)
}

func (p openRouter) transcribe(ctx context.Context, wav []byte) (string, error) {
	resp, err := p.post(ctx, "/audio/transcriptions", map[string]any{
		"model":       p.sttModel,
		"input_audio": map[string]string{"data": base64.StdEncoding.EncodeToString(wav), "format": "wav"},
	})
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", upstreamStatus(resp.StatusCode)
	}
	var transcript struct {
		Text *string `json:"text"`
	}
	if err := decodeJSON(resp.Body, 1<<20, &transcript); err != nil {
		return "", err
	}
	if transcript.Text == nil {
		return "", errors.New("invalid transcription response")
	}
	return *transcript.Text, nil
}

func (p openRouter) synthesize(ctx context.Context, text string) ([]byte, error) {
	input := map[string]string{"model": p.ttsModel, "input": text, "response_format": "mp3"}
	if p.ttsVoice != "" {
		input["voice"] = p.ttsVoice
	}
	resp, err := p.post(ctx, "/audio/speech", input)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, upstreamStatus(resp.StatusCode)
	}
	mediaType, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	if mediaType != "audio/mpeg" && mediaType != "audio/mp3" {
		return nil, errors.New("invalid synthesis response type")
	}
	audio, err := readBounded(resp.Body, maxProviderOutput)
	if err == nil && len(audio) == 0 {
		return nil, errors.New("empty synthesis response")
	}
	return audio, err
}

func (p openRouter) post(ctx context.Context, path string, input any) (*http.Response, error) {

	body, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, openRouterURL+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer "+p.key)
	return p.client.Do(request)
}

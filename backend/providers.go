package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type openRouter struct {
	client *http.Client
	key    string
}

func (p openRouter) complete(ctx context.Context, input chatRequest) (*http.Response, error) {
	return postJSON(ctx, p.client, "https://openrouter.ai/api/v1/chat/completions", "Authorization", "Bearer "+p.key, input)
}

type elevenLabs struct {
	client     *http.Client
	key, voice string
}

func (p elevenLabs) synthesize(ctx context.Context, text string) ([]byte, error) {
	resp, err := postJSON(ctx, p.client, "https://api.elevenlabs.io/v1/text-to-speech/"+url.PathEscape(p.voice)+"?output_format=mp3_44100_128", "xi-api-key", p.key,
		map[string]string{"text": text, "model_id": "eleven_flash_v2_5"})
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, upstreamStatus(resp.StatusCode)
	}
	audio, err := readBounded(resp.Body, maxProviderOutput)
	if err == nil && (len(audio) == 0 || !strings.HasPrefix(resp.Header.Get("Content-Type"), "audio/")) {
		return nil, errors.New("invalid audio response")
	}
	return audio, err
}

type soniox struct {
	client *http.Client
	key    string
}

const sonioxURL = "https://api.soniox.com/v1"

func (p soniox) transcribe(ctx context.Context, wav []byte) (string, error) {
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, err := form.CreateFormFile("file", "turn.wav")
	if err != nil {
		return "", err
	}
	if _, err := part.Write(wav); err != nil {
		return "", err
	}
	if err := form.Close(); err != nil {
		return "", err
	}
	var audio, job struct {
		ID string `json:"id"`
	}
	if err := p.request(ctx, http.MethodPost, "/files", form.FormDataContentType(), &body, &audio); err != nil {
		return "", err
	}
	if !requestID.MatchString(audio.ID) {
		return "", errors.New("invalid upload ID")
	}
	defer p.remove("/files/" + audio.ID)
	input, _ := json.Marshal(map[string]string{"model": "stt-async-v6", "file_id": audio.ID})
	if err := p.request(ctx, http.MethodPost, "/transcriptions", "application/json", bytes.NewReader(input), &job); err != nil {
		return "", err
	}
	if !requestID.MatchString(job.ID) {
		return "", errors.New("invalid transcription ID")
	}
	path := "/transcriptions/" + job.ID
	defer p.remove(path)
	ticker := time.NewTicker(400 * time.Millisecond)
	defer ticker.Stop()
	for {
		var job struct {
			Status string `json:"status"`
		}
		if err := p.request(ctx, http.MethodGet, path, "", nil, &job); err != nil {
			return "", err
		}
		switch job.Status {
		case "completed":
			var transcript struct {
				Text string `json:"text"`
			}
			err := p.request(ctx, http.MethodGet, path+"/transcript", "", nil, &transcript)
			return transcript.Text, err
		case "queued", "processing":
		default:
			return "", errors.New("transcription failed")
		}
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-ticker.C:
		}
	}
}

func (p soniox) request(ctx context.Context, method, path, contentType string, body io.Reader, into any) error {
	request, err := http.NewRequestWithContext(ctx, method, sonioxURL+path, body)
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+p.key)
	if contentType != "" {
		request.Header.Set("Content-Type", contentType)
	}
	response, err := p.client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return upstreamStatus(response.StatusCode)
	}
	if into == nil {
		return nil
	}
	return decodeJSON(response.Body, 1<<20, into)
}

func (p soniox) remove(path string) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := p.request(ctx, http.MethodDelete, path, "", nil, nil); err != nil && !errors.Is(err, upstreamStatus(404)) {
		log.Printf("Soniox cleanup %s: %v", path, err)
	}
}

func postJSON(ctx context.Context, client *http.Client, endpoint, authHeader, credential string, input any) (*http.Response, error) {
	body, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set(authHeader, credential)
	return client.Do(request)
}

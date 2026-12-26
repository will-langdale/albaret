package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

const router = "https://openrouter.ai/api/v1/"

type object = map[string]any

var client = &http.Client{Timeout: 40 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func request(ctx context.Context, path string, payload object, result any) error {
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", router+path, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+os.Getenv("OPENROUTER_API_KEY"))
	req.Header.Set("Content-Type", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return errors.New("provider unavailable")
	}
	return json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(result)
}
func registerVoice(mux *http.ServeMux, events *eventLog) {
	mode := "off"
	if os.Getenv("OPENROUTER_API_KEY") != "" {
		mode = "OpenRouter"
	}
	if os.Getenv("APP_MOCK") == "1" {
		mode = "Mock"
	}
	mux.HandleFunc("GET /api/voice", func(w http.ResponseWriter, r *http.Request) { respond(w, mode) })
	mux.HandleFunc("POST /api/transcribe", func(w http.ResponseWriter, r *http.Request) {
		if mode != "OpenRouter" {
			w.WriteHeader(503)
			return
		}
		var body struct {
			Audio     []byte
			AttemptID string
			Segment   int
		}
		if !decode(w, r, &body) {
			return
		}
		if len(body.Audio) < 44 || len(body.Audio) > 1100000 || string(body.Audio[:4]) != "RIFF" || string(body.Audio[8:12]) != "WAVE" {
			w.WriteHeader(400)
			return
		}
		var out struct{ Text, Model string }
		model := env("OPENROUTER_TRANSCRIPTION_MODEL", "openai/whisper-large-v3-turbo")
		started := time.Now()
		err := request(r.Context(), "audio/transcriptions", object{"model": model, "input_audio": object{"format": "wav", "data": body.Audio}}, &out)
		events.record("transcription.result", body.AttemptID, rand.Text(), object{"segment": body.Segment, "requestedModel": model, "model": out.Model, "ok": err == nil, "durationMs": time.Since(started).Milliseconds()})
		if err != nil {
			w.WriteHeader(502)
			return
		}
		respond(w, strings.TrimSpace(out.Text))
	})
	mux.HandleFunc("POST /api/command", func(w http.ResponseWriter, r *http.Request) {
		if mode != "OpenRouter" {
			w.WriteHeader(503)
			return
		}
		command(w, r, events)
	})
}

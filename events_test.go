package main

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestHistoryExports(t *testing.T) {
	dir := t.TempDir()
	const journal = "{\"ID\":\"legacy\",\"Base\":0,\"Source\":\"manual\",\"Speech\":\"\",\"At\":0,\"Removed\":\"\",\"Inserted\":\"bear\",\"Revision\":1,\"Time\":\"2026-01-01T00:00:00Z\"}\n"
	if err := os.WriteFile(filepath.Join(dir, "history.jsonl"), []byte(journal), 0600); err != nil {
		t.Fatal(err)
	}
	s, err := load(dir)
	if err != nil {
		t.Fatal(err)
	}
	s.events, err = openEvents(dir, true)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { s.events.db.Close() }()
	_, proxy, _ := net.ParseCIDR("10.0.0.0/24")
	a := auth{Header: "X-User", Identity: "me", Networks: []*net.IPNet{proxy}}
	h := handler(s, a)
	call := func(method, path, body string, signedIn bool) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.RemoteAddr = "10.0.0.1:80"
		r.Header.Set("X-Albaret", "1")
		if signedIn {
			r.Header.Set("X-User", "me")
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	for _, path := range []string{"/api/history/events", "/api/history/raw", "/api/history/config"} {
		if w := call("GET", path, "", false); w.Code != 403 {
			t.Fatal(path, w.Code)
		}
	}
	if w := call("GET", "/api/history/raw", "", true); w.Body.String() != journal ||
		w.Header().Get("Content-Disposition") != `attachment; filename="history.jsonl"` ||
		w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal(w.Result().Status, w.Header(), w.Body.String())
	}
	const batch = `[{"session":"tab","order":1,"attempt":"voice1","kind":"voice.transcribed","at":"2026-01-01T00:00:00Z","data":{"transcript":"Change bear to wolf"}}]`
	for range 2 {
		if w := call("POST", "/api/history/events", batch, true); w.Code != 204 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	if w := call("POST", "/api/document", `{"ID":"change","Base":1,"Source":"command","AttemptID":"voice1","At":0,"Removed":"bear","Inserted":"wolf"}`, true); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	w := call("GET", "/api/history/events?attempt=voice1&limit=1", "", true)
	var first storedActivity
	d := json.NewDecoder(w.Body)
	if err := d.Decode(&first); err != nil || first.Kind != "voice.transcribed" || first.Source != "browser" || first.Attempt != "voice1" || first.Seq < 1 {
		t.Fatal(first, err)
	}
	if err := d.Decode(new(any)); err != io.EOF {
		t.Fatal("expected one row", err)
	}
	w = call("GET", "/api/history/events?attempt=voice1&after="+strconv.FormatInt(first.Seq, 10), "", true)
	var after storedActivity
	d = json.NewDecoder(w.Body)
	if err := d.Decode(&after); err != nil || after.Kind != "document.saved" {
		t.Fatal("retried event was duplicated or save event was missing", after, err)
	}
	if w := call("GET", "/api/history/events?limit=0", "", true); w.Code != 400 {
		t.Fatal(w.Code)
	}
	if w := call("GET", "/api/history/raw", "", true); !strings.HasPrefix(w.Body.String(), journal) ||
		!strings.Contains(w.Body.String(), `"AttemptID":"voice1"`) {
		t.Fatal(w.Body.String())
	}
	if _, err = s.events.db.ExecContext(context.Background(), "UPDATE events SET received = ? WHERE source = 'browser'", time.Now().Add(-15*24*time.Hour).UnixMilli()); err != nil {
		t.Fatal(err)
	}
	if err = s.events.db.Close(); err != nil {
		t.Fatal(err)
	}
	s.events, err = openEvents(dir, false)
	if err != nil {
		t.Fatal(err)
	}
	h = handler(s, a)
	if w := call("GET", "/api/history/config", "", true); w.Body.String() != "false\n" {
		t.Fatal(w.Body.String())
	}
	if w := call("POST", "/api/history/events", strings.Replace(batch, "voice1", "voice2", 1), true); w.Code != 204 {
		t.Fatal(w.Code)
	}
	w = call("GET", "/api/history/events?attempt=voice1", "", true)
	d = json.NewDecoder(w.Body)
	var saved storedActivity
	if err := d.Decode(&saved); err != nil || saved.Kind != "document.saved" || saved.Seq <= first.Seq ||
		!strings.Contains(string(saved.Data), `"transaction":"change"`) {
		t.Fatal(saved, err)
	}
	if err := d.Decode(new(any)); err != io.EOF {
		t.Fatal("expected only the saved event", err)
	}
	w = call("GET", "/api/history/events?after=0&attempt=voice2", "", true)
	if w.Body.Len() != 0 {
		t.Fatal(w.Body.String())
	}
}

type providerTransport func(*http.Request) (*http.Response, error)

func (fn providerTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	return fn(r)
}

func TestCommandProviderHistory(t *testing.T) {
	t.Setenv("APP_MOCK", "")
	t.Setenv("OPENROUTER_API_KEY", "test")
	t.Setenv("OPENROUTER_COMMAND_MODEL", "test/requested")
	s, err := load(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	s.events, err = openEvents(s.dir, true)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.events.db.Close() })
	original := client
	t.Cleanup(func() { client = original })
	client = &http.Client{Transport: providerTransport(func(r *http.Request) (*http.Response, error) {
		body, err := io.ReadAll(r.Body)
		if err != nil || !strings.Contains(string(body), "Change the bear") || strings.Contains(string(body), "voice-test") {
			t.Fatal("unexpected provider request", err, string(body))
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Body:       io.NopCloser(strings.NewReader(`{"model":"test/served","choices":[{"message":{"content":"{\"revision\":5,\"ops\":[],\"reason\":\"Clarify\"}"}}]}`)),
		}, nil
	})}
	h := handler(s, auth{})
	req := httptest.NewRequest("POST", "/api/command", strings.NewReader(
		`{"revision":5,"text":"A private manuscript about a bear","instruction":"Change the bear","from":0,"to":0,"selected":"","recent":[],"attemptId":"voice-test"}`))
	req.Header.Set("X-Albaret", "1")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "Clarify") {
		t.Fatal(w.Code, w.Body.String())
	}
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/api/history/events?attempt=voice-test", nil))
	if w.Code != 200 || strings.Contains(w.Body.String(), "private manuscript") {
		t.Fatal(w.Code, w.Body.String())
	}
	d := json.NewDecoder(w.Body)
	var requested, proposed storedActivity
	if d.Decode(&requested) != nil || d.Decode(&proposed) != nil ||
		requested.Kind != "command.requested" || proposed.Kind != "command.proposed" ||
		!strings.Contains(string(requested.Data), `"requestedModel":"test/requested"`) ||
		!strings.Contains(string(proposed.Data), `"model":"test/served"`) ||
		!strings.Contains(string(proposed.Data), `"reason":"Clarify"`) {
		t.Fatal(requested, proposed)
	}
}

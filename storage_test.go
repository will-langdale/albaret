package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestRecovery(t *testing.T) {
	dir := t.TempDir()
	s, err := load(dir)
	if err != nil {
		t.Fatal(err)
	}
	c := change{ID: "first", Inserted: "🐻 forêt", Source: "dictation"}
	for range 2 {
		if rev, err := s.commit(c); rev != 1 || err != nil {
			t.Fatal(rev, err)
		}
	}
	c.ID = "second"
	if _, err = s.commit(c); err != conflict {
		t.Fatal(err)
	}
	c.Base = 1
	c.At = 2
	if _, err = s.commit(c); err != invalid {
		t.Fatal(err)
	}
	c.At = 4
	c.Inserted = "!"
	if _, err = s.commit(c); err != nil {
		t.Fatal(err)
	}
	f, err := os.OpenFile(filepath.Join(dir, "history.jsonl"), os.O_APPEND|os.O_WRONLY, 0600)
	if err != nil {
		t.Fatal(err)
	}
	f.WriteString("{")
	f.Close()
	os.Remove(filepath.Join(dir, "manuscript.md"))
	s, err = load(dir)
	if err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(filepath.Join(dir, "manuscript.md"))
	if string(data) != "🐻! forêt" || s.doc.Revision != 2 {
		t.Fatal(s.doc)
	}
}
func TestBoundary(t *testing.T) {
	t.Setenv("APP_AUTH_MODE", "proxy")
	t.Setenv("APP_ALLOWED_IDENTITY", "")
	if _, err := authentication("0.0.0.0"); err == nil {
		t.Fatal("open")
	}
	t.Setenv("APP_ALLOWED_IDENTITY", "me")
	t.Setenv("APP_TRUSTED_PROXIES", "10.0.0.0/24")
	t.Setenv("APP_AUTH_HEADER", "X-User")
	a, err := authentication("")
	if err != nil {
		t.Fatal(err)
	}
	h := handler(&store{}, a)
	for _, tc := range []struct {
		ip, user, path, method string
		status                 int
	}{
		{"1.2.3.4", "", "/healthz", "GET", 200}, {"1.2.3.4", "me", "/", "GET", 403}, {"10.0.0.1", "", "/", "GET", 403}, {"10.0.0.1", "other", "/", "GET", 403}, {"10.0.0.1", "me", "/api/document", "GET", 200}, {"10.0.0.1", "me", "/api/document", "POST", 403}} {
		r := httptest.NewRequest(tc.method, tc.path, http.NoBody)
		r.RemoteAddr = tc.ip + ":80"
		r.Header.Set("X-User", tc.user)
		r.Header.Set("Origin", "https://other.example")
		r.Header.Set("X-Albaret", "1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.status {
			t.Fatal(tc, w.Code)
		}
	}
}

func TestNoProvider(t *testing.T) {
	t.Setenv("APP_MOCK", "")
	t.Setenv("OPENROUTER_API_KEY", "")
	h := handler(&store{}, auth{})
	for _, path := range []string{"/api/transcribe", "/api/command"} {
		req := httptest.NewRequest("POST", path, nil)
		req.Header.Set("X-Albaret", "1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if w.Code != 503 {
			t.Fatal(w.Code)
		}
	}
}

package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

//go:embed dist
var assets embed.FS

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

type auth struct {
	Header, Identity string
	Networks         []*net.IPNet
}

func authentication(bind string) (auth, error) {
	var a auth
	mode := os.Getenv("APP_AUTH_MODE")
	if mode == "development" || mode == "" && net.ParseIP(bind).IsLoopback() {
		return a, nil
	}
	a.Header = env("APP_AUTH_HEADER", "X-Vouch-User")
	a.Identity = os.Getenv("APP_ALLOWED_IDENTITY")
	if mode != "proxy" || a.Identity == "" || strings.TrimSpace(a.Identity) != a.Identity || strings.ContainsAny(a.Identity, ",\r\n") || strings.ContainsAny(a.Header, " \t\r\n:") {
		return a, errors.New("invalid proxy authentication configuration")
	}
	for _, addr := range strings.Split(os.Getenv("APP_TRUSTED_PROXIES"), ",") {
		addr = strings.TrimSpace(addr)
		if ip := net.ParseIP(addr); ip != nil {
			if ip.To4() != nil {
				addr += "/32"
			} else {
				addr += "/128"
			}
		}
		_, network, err := net.ParseCIDR(addr)
		if err != nil {
			return a, errors.New("invalid trusted proxy")
		}
		a.Networks = append(a.Networks, network)
	}
	return a, nil
}
func (a auth) allows(r *http.Request) bool {
	if a.Identity == "" {
		return true
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	values := r.Header.Values(a.Header)
	if err != nil || len(values) != 1 || values[0] != a.Identity {
		return false
	}
	for _, n := range a.Networks {
		if n.Contains(net.ParseIP(host)) {
			return true
		}
	}
	return false
}
func respond(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}
func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 14<<20))
	d.DisallowUnknownFields()
	if d.Decode(v) != nil || d.Decode(new(any)) != io.EOF {
		http.Error(w, "Invalid request", 400)
		return false
	}
	return true
}
func handler(s *store, a auth) http.Handler {
	mux := http.NewServeMux()
	root, _ := fs.Sub(assets, "dist")
	mux.Handle("GET /", http.FileServerFS(root))
	mux.HandleFunc("GET /api/document", func(w http.ResponseWriter, r *http.Request) {
		s.Lock()
		defer s.Unlock()
		respond(w, s.doc)
	})
	mux.HandleFunc("POST /api/document", func(w http.ResponseWriter, r *http.Request) {
		var c change
		if !decode(w, r, &c) {
			return
		}
		if c.Source == "initial" {
			w.WriteHeader(400)
			return
		}
		rev, err := s.commit(c)
		switch err {
		case nil:
			s.events.record("document.saved", c.AttemptID, "save:"+c.ID, object{"transaction": c.ID, "revision": rev, "base": c.Base})
			respond(w, rev)
		case conflict:
			w.WriteHeader(409)
		case invalid:
			w.WriteHeader(422)
		default:
			w.WriteHeader(503)
		}
	})
	mux.HandleFunc("GET /api/history/raw", s.exportJournal)
	mux.HandleFunc("GET /api/history/events", s.events.export)
	mux.HandleFunc("GET /api/history/config", func(w http.ResponseWriter, _ *http.Request) {
		if s.events != nil && s.events.db == nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		respond(w, s.events.enabled())
	})
	mux.HandleFunc("POST /api/history/events", s.events.ingest)
	registerVoice(mux, s.events)
	protected := http.NewCrossOriginProtection().Handler(mux)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
		if r.URL.Path == "/healthz" && r.Method == "GET" {
			io.WriteString(w, "ok\n")
			return
		}
		if !a.allows(r) || r.Method == "POST" && r.Header.Get("X-Albaret") != "1" {
			w.WriteHeader(403)
			return
		}
		protected.ServeHTTP(w, r)
	})
}
func main() {
	bind := env("APP_BIND_ADDR", "127.0.0.1")
	a, err := authentication(bind)
	if err != nil {
		log.Fatal(err)
	}
	s, err := load(env("APP_DATA_DIR", "data"))
	if err != nil {
		log.Fatal(err)
	}
	s.events, err = openEvents(s.dir, os.Getenv("APP_EVENT_CAPTURE") == "1")
	if err != nil {
		log.Print("Could not open activity history: ", err)
		s.events = &eventLog{}
	}
	if s.events != nil && s.events.db != nil {
		defer s.events.db.Close()
	}
	server := http.Server{Addr: net.JoinHostPort(bind, env("APP_PORT", "8080")), Handler: handler(s, a), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 90 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if s.events != nil && s.events.db != nil {
		go s.events.maintain(ctx)
	}
	go func() {
		log.Print("Listening on ", server.Addr)
		if err := server.ListenAndServe(); err != http.ErrServerClosed {
			log.Fatal(err)
		}
	}()
	<-ctx.Done()
	timeout, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := server.Shutdown(timeout); err != nil {
		log.Print("Shutdown timed out")
	}
}

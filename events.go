package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime/debug"
	"strconv"
	"time"

	_ "github.com/ncruces/go-sqlite3/driver"
	_ "github.com/ncruces/go-sqlite3/embed"
)

const eventRetention = 14 * 24 * time.Hour

var eventID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,100}$`)
var buildRevision string
var invalidEventQuery = errors.New("invalid activity filters")

type eventLog struct {
	db      *sql.DB
	capture bool
	build   string
}

type activity struct {
	ID      string          `json:"id"`
	Attempt string          `json:"attempt,omitempty"`
	Session string          `json:"session,omitempty"`
	Order   int             `json:"order,omitempty"`
	At      *time.Time      `json:"at,omitempty"`
	Kind    string          `json:"kind"`
	Data    json.RawMessage `json:"data"`
}

type storedActivity struct {
	Seq      int64     `json:"seq"`
	Version  int       `json:"version"`
	Received time.Time `json:"received"`
	Source   string    `json:"source"`
	Build    string    `json:"build,omitempty"`
	activity
}

func openEvents(dir string, capture bool) (*eventLog, error) {
	path, err := filepath.Abs(filepath.Join(dir, "events.sqlite"))
	if err != nil {
		return nil, err
	}
	if !capture {
		if _, err := os.Stat(path); os.IsNotExist(err) {
			return nil, nil
		} else if err != nil {
			return nil, err
		}
	}
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err = file.Close(); err != nil {
		return nil, err
	}

	dsn := url.URL{Scheme: "file", Path: path, RawQuery: "_pragma=busy_timeout(1500)&_pragma=secure_delete(ON)"}
	db, err := sql.Open("sqlite3", dsn.String())
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(8)
	_, err = db.Exec(`
		PRAGMA journal_mode=WAL;
		CREATE TABLE IF NOT EXISTS events (
			seq INTEGER PRIMARY KEY AUTOINCREMENT,
			id TEXT NOT NULL UNIQUE,
			attempt TEXT NOT NULL,
			received INTEGER NOT NULL,
			source TEXT NOT NULL,
			build TEXT NOT NULL,
			payload TEXT NOT NULL
		);
		CREATE INDEX IF NOT EXISTS events_attempt ON events(attempt, seq);
		CREATE INDEX IF NOT EXISTS events_received ON events(received);
	`)
	if err != nil {
		db.Close()
		return nil, err
	}
	build := buildRevision
	if info, ok := debug.ReadBuildInfo(); build == "" && ok {
		for _, setting := range info.Settings {
			if setting.Key == "vcs.revision" {
				build = setting.Value
			}
			if setting.Key == "vcs.modified" && setting.Value == "true" && build != "" {
				build += "+dirty"
			}
		}
	}
	events := &eventLog{db: db, capture: capture, build: build}
	if err = events.prune(context.Background()); err != nil {
		db.Close()
		return nil, err
	}
	return events, nil
}

func (l *eventLog) enabled() bool {
	return l != nil && l.db != nil && l.capture
}

func (l *eventLog) prune(ctx context.Context) error {
	_, err := l.db.ExecContext(ctx, "DELETE FROM events WHERE received < ?", time.Now().Add(-eventRetention).UnixMilli())
	return err
}

func (l *eventLog) maintain(ctx context.Context) {
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if l.prune(ctx) != nil && ctx.Err() == nil {
				log.Print("Could not prune activity history")
			}
		}
	}
}

func (l *eventLog) append(ctx context.Context, source string, batch []activity) error {
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := time.Now().UnixMilli()
	for _, item := range batch {
		data, err := json.Marshal(item)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO events(id, attempt, received, source, build, payload)
			VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
			item.ID, item.Attempt, now, source, l.build, data); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (l *eventLog) record(kind, attempt, id string, data any) {
	if !l.enabled() || !eventID.MatchString(attempt) {
		return
	}
	payload, err := json.Marshal(data)
	if err != nil {
		return
	}
	// Use an independent, bounded context so a disconnected client can still have an outcome.
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if l.append(ctx, "server", []activity{{ID: "server:" + id, Attempt: attempt, Kind: kind, Data: payload}}) != nil {
		log.Print("Could not write activity history")
	}
}

func (l *eventLog) ingest(w http.ResponseWriter, r *http.Request) {
	if !l.enabled() {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 512<<10)
	var batch []activity
	if !decode(w, r, &batch) {
		return
	}
	if len(batch) == 0 || len(batch) > 64 {
		w.WriteHeader(http.StatusUnprocessableEntity)
		return
	}
	for i := range batch {
		item := &batch[i]
		switch item.Kind {
		case "selection.changed", "voice.started", "voice.transcribed", "voice.finished",
			"voice.capture_ready", "voice.capture_stopped",
			"command.finished", "command.mock_proposed", "editor.applied", "document.save_rejected":
		default:
			w.WriteHeader(http.StatusUnprocessableEntity)
			return
		}
		if !eventID.MatchString(item.Session) || item.Order <= 0 || item.At == nil ||
			(item.Attempt != "" && !eventID.MatchString(item.Attempt)) || len(item.Data) == 0 || item.Data[0] != '{' {
			w.WriteHeader(http.StatusUnprocessableEntity)
			return
		}
		item.ID = "browser:" + item.Session + ":" + strconv.Itoa(item.Order)
	}
	if l.append(r.Context(), "browser", batch) != nil {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func attachment(w http.ResponseWriter, name string) {
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Content-Disposition", "attachment; filename=\""+name+"\"")
}

func (l *eventLog) export(w http.ResponseWriter, r *http.Request) {
	q, err := url.ParseQuery(r.URL.RawQuery)
	var after, limit int64 = 0, -1
	attempt := q.Get("attempt")
	for key, values := range q {
		if err != nil {
			break
		}
		if len(values) != 1 {
			err = invalidEventQuery
			break
		}
		switch key {
		case "after":
			after, err = strconv.ParseInt(values[0], 10, 64)
		case "limit":
			limit, err = strconv.ParseInt(values[0], 10, 64)
			if err == nil && (limit < 1 || limit > 10000) {
				err = invalidEventQuery
			}
		case "attempt":
			if !eventID.MatchString(attempt) {
				err = invalidEventQuery
			}
		default:
			err = invalidEventQuery
		}
	}
	if err != nil || after < 0 {
		http.Error(w, "Invalid activity filters", http.StatusBadRequest)
		return
	}
	if l == nil {
		attachment(w, "events.jsonl")
		return
	}
	if l.db == nil {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	query := "SELECT seq, received, source, build, payload FROM events WHERE seq > ? AND received >= ?"
	args := []any{after, time.Now().Add(-eventRetention).UnixMilli()}
	if attempt != "" {
		query += " AND attempt = ?"
		args = append(args, attempt)
	}
	rows, err := l.db.QueryContext(r.Context(), query+" ORDER BY seq LIMIT ?", append(args, limit)...)
	if err != nil {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	defer rows.Close()
	attachment(w, "events.jsonl")
	encoder := json.NewEncoder(w)
	for rows.Next() {
		var item storedActivity
		var received int64
		var payload []byte
		if rows.Scan(&item.Seq, &received, &item.Source, &item.Build, &payload) != nil ||
			json.Unmarshal(payload, &item.activity) != nil {
			panic(http.ErrAbortHandler)
		}
		item.Version = 1
		item.Received = time.UnixMilli(received).UTC()
		if encoder.Encode(item) != nil {
			panic(http.ErrAbortHandler)
		}
	}
	if rows.Err() != nil {
		panic(http.ErrAbortHandler)
	}
}

func (s *store) exportJournal(w http.ResponseWriter, _ *http.Request) {
	file, size, err := s.journalSnapshot()
	if err != nil && !os.IsNotExist(err) {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	attachment(w, "history.jsonl")
	w.Header().Set("Content-Length", strconv.FormatInt(size, 10))
	if file != nil {
		defer file.Close()
		if _, err := io.CopyN(w, file, size); err != nil {
			panic(http.ErrAbortHandler)
		}
	}
}

func (s *store) journalSnapshot() (*os.File, int64, error) {
	s.Lock()
	defer s.Unlock()
	if s.broken {
		return nil, 0, invalid
	}
	file, err := os.Open(filepath.Join(s.dir, "history.jsonl"))
	if err != nil {
		return nil, 0, err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, 0, err
	}
	return file, info.Size(), nil
}

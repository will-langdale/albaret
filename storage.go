package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const maxDocument = 1 << 20

var conflict = errors.New("revision conflict")
var invalid = errors.New("invalid transaction")

type change struct {
	ID                string
	Base              int
	Source, Speech    string
	At                int // UTF-8 byte offset
	Removed, Inserted string
	AttemptID         string `json:",omitempty"`
}

func fingerprint(c change) [32]byte {
	data, _ := json.Marshal(c)
	return sha256.Sum256(data)
}

type record struct {
	change
	Revision int
	Time     time.Time
}
type document struct {
	Text     string
	Revision int
}
type store struct {
	sync.Mutex
	dir    string
	doc    document
	ids    map[string][32]byte
	broken bool
	events *eventLog
}

func (s *store) next(c change) (string, error) {
	t := s.doc.Text
	if c.Base != s.doc.Revision || c.ID == "" || len(c.ID) > 100 || len(c.Speech) > 65536 || c.At < 0 || c.At > len(t) || !strings.HasPrefix(t[c.At:], c.Removed) || !utf8.ValidString(t[:c.At]) {
		return "", invalid
	}
	if c.AttemptID != "" && !eventID.MatchString(c.AttemptID) {
		return "", invalid
	}
	switch c.Source {
	case "manual", "undo", "redo", "dictation", "command", "initial":
	default:
		return "", invalid
	}
	next := t[:c.At] + c.Inserted + t[c.At+len(c.Removed):]
	if !utf8.ValidString(next) || len(next) > maxDocument {
		return "", invalid
	}
	return next, nil
}
func (s *store) snapshot() error {
	f, err := os.CreateTemp(s.dir, ".snapshot-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.WriteString(s.doc.Text); err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err = os.Rename(f.Name(), filepath.Join(s.dir, "manuscript.md")); err != nil {
		return err
	}
	dir, err := os.Open(s.dir)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}

// A synced newline commits a transaction. The Markdown snapshot can be rebuilt on restart.
func (s *store) commit(c change) (int, error) {
	s.Lock()
	defer s.Unlock()
	if s.broken {
		return 0, errors.New("restart required")
	}
	if hash, ok := s.ids[c.ID]; ok {
		if hash != fingerprint(c) || c.Base+1 != s.doc.Revision {
			return 0, conflict
		}
		return c.Base + 1, s.snapshot()
	}
	if c.Base != s.doc.Revision {
		return 0, conflict
	}
	next, err := s.next(c)
	if err != nil {
		return 0, err
	}
	r := record{c, c.Base + 1, time.Now().UTC()}
	line, err := json.Marshal(r)
	if err != nil {
		return 0, err
	}
	f, err := os.OpenFile(filepath.Join(s.dir, "history.jsonl"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0600)
	if err != nil {
		return 0, err
	}
	if _, err = f.Write(append(line, '\n')); err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		s.broken = true
		return 0, err
	}
	s.doc = document{next, r.Revision}
	s.ids[c.ID] = fingerprint(c)
	return r.Revision, s.snapshot()
}
func load(dir string) (*store, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	s := &store{dir: dir, ids: map[string][32]byte{}}
	path := filepath.Join(dir, "history.jsonl")
	data, err := os.ReadFile(path)
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	end := bytes.LastIndexByte(data, '\n') + 1
	if end < len(data) {
		if err = os.Truncate(path, int64(end)); err != nil {
			return nil, err
		}
	}
	for line := range bytes.SplitSeq(data[:end], []byte{'\n'}) {
		if len(line) == 0 {
			continue
		}
		var r record
		if json.Unmarshal(line, &r) != nil || r.Revision != s.doc.Revision+1 || s.ids[r.ID] != [32]byte{} {
			return nil, fmt.Errorf("invalid history at %d", s.doc.Revision)
		}
		next, err := s.next(r.change)
		if err != nil {
			return nil, err
		}
		s.doc = document{next, r.Revision}
		s.ids[r.ID] = fingerprint(r.change)
	}
	if s.doc.Revision == 0 {
		initial, err := os.ReadFile(filepath.Join(dir, "manuscript.md"))
		if err != nil && !os.IsNotExist(err) {
			return nil, err
		}
		if len(initial) > 0 {
			_, err = s.commit(change{ID: "initial", Source: "initial", Inserted: string(initial)})
			return s, err
		}
	}
	return s, s.snapshot()
}

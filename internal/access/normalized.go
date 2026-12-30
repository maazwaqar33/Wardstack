package access

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/url"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/events"
)

func (s *Server) normalizedQuery(raw string, binding []byte, high uint64) (events.Query, error) {
	var q events.Query
	if len(raw) > 2048 {
		return q, badCase
	}
	params, err := url.ParseQuery(raw)
	if err != nil {
		return q, badCase
	}
	for _, values := range params {
		if len(values) != 1 || values[0] == "" {
			return q, badCase
		}
	}
	if params.Has("cursor") {
		token, err := base64.RawURLEncoding.Strict().DecodeString(params.Get("cursor"))
		if err != nil || len(params) != 1 || len(token) < s.vault.Overhead() {
			return q, badCase
		}
		plain, err := s.vault.Open(nil, nil, token, binding)
		if err != nil || json.Unmarshal(plain, &q) != nil || q.High > high || q.Key != 0 || q.Limit < 1 || q.Limit > 100 || !events.Known(q.TieType) || !q.ValidFilters() {
			return q, badCase
		}
		return q, nil
	}
	if params.Has("id") {
		related := params.Get("related") == "1"
		if related {
			params.Del("related")
		}
		kind, key, ok := events.ParseReference(params.Get("id"), s.workspace, s.location)
		if !ok || len(params) != 1 {
			return q, badCase
		}
		return events.Query{Type: kind, Key: key, High: high, Limit: 1, Related: related}, nil
	}
	q.Type = params.Get("type")
	if q.Type != "" && !events.Known(q.Type) {
		return q, badCase
	}
	params.Del("type")
	q.Risk, q.Outcome, q.Summary = params.Get("risk"), params.Get("outcome"), params.Get("q")
	if !q.ValidFilters() {
		return q, badCase
	}
	params.Del("risk")
	params.Del("outcome")
	params.Del("q")
	// Reuse the heartbeat API's source, window and page bounds. Its cursor
	// has a distinct binding and is never parsed as a normalized cursor.
	window, err := s.pageParams(params.Encode(), binding, high)
	if err != nil {
		return q, badCase
	}
	// The tables store microseconds. Round both edges up to preserve
	// the inclusive start and exclusive end of a finer-grained request.
	ceil := func(t time.Time) time.Time {
		return t.Add(time.Microsecond - time.Nanosecond).Truncate(time.Microsecond)
	}
	q.From, q.To = ceil(window.From), ceil(window.To)
	if !q.From.Before(q.To) || q.To.Year() > 9999 {
		return q, badCase
	}
	q.Source, q.Limit, q.High = window.Source, window.Limit, high
	return q, nil
}

func (s *Server) normalizedEvents(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	session := s.sessionDigest(cookie(r, sessionCookie))
	high, err := s.watermark(ctx, session)
	if err != nil {
		reply(w, nil, err)
		return
	}
	binding := append(append(s.binding(), "/normalized-events/v2/"...), session...)
	q, err := s.normalizedQuery(r.URL.RawQuery, binding, high)
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer tx.Rollback()
	items, more, err := events.Read(ctx, tx, s.workspace, s.location, q)
	if err != nil {
		reply(w, nil, err)
		return
	}
	if q.Key != 0 && len(items) == 0 {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	result := struct {
		Events  []events.Record       `json:"events"`
		Next    string                `json:"next,omitempty"`
		Related *events.Relationships `json:"related,omitempty"`
	}{Events: items}
	if q.Related {
		result.Related, err = events.Correlate(ctx, tx, items[0], q.High)
		if err != nil {
			reply(w, nil, err)
			return
		}
	}
	if err = tx.Commit(); err != nil {
		reply(w, nil, err)
		return
	}
	if more {
		last := items[len(items)-1]
		q.Before, q.TieType, q.TieKey = last.Recorded, last.Type, last.Evidence.Key
		plain, err := json.Marshal(q)
		if err != nil {
			reply(w, nil, err)
			return
		}
		result.Next = base64.RawURLEncoding.EncodeToString(s.vault.Seal(nil, nil, plain, binding))
	}
	reply(w, result, nil)
}

package access

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/events"
	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
)

// Authorize against the current session on every page and stream poll.
// The client never supplies either part of the installation scope.
func (s *Server) watermark(ctx context.Context, session []byte) (uint64, error) {
	var revision uint64
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE((SELECT revision FROM signal_clock
 WHERE workspace_id=? AND location_id=?),0) FROM installation_owner
 WHERE singleton=1 AND session_digest=? AND session_expiry>UTC_TIMESTAMP(6)`, s.workspace, s.location, session).Scan(&revision)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, denied
	}
	return revision, err
}

type eventPage struct {
	From, To, Before       time.Time
	Source, High, Revision uint64
	Limit                  int
}

type observation struct {
	heartbeat.Capacity
	EventID     string    `json:"event_id,omitempty"`
	Revision    uint64    `json:"revision,string"`
	Source      uint64    `json:"source,string"`
	Observed    time.Time `json:"observed_at"`
	Received    time.Time `json:"received_at"`
	Arch        *string   `json:"linux_arch,omitempty"`
	CPUs        *uint16   `json:"logical_cpus,omitempty"`
	Pending     *uint32   `json:"pending,omitempty"`
	Quarantined *uint64   `json:"quarantined,omitempty"`
	Refused     *uint64   `json:"refused,omitempty"`
}

func (s *Server) pageParams(raw string, binding []byte, high uint64) (eventPage, error) {
	p := eventPage{Limit: 50, High: high, To: time.Now().UTC()}
	values, err := url.ParseQuery(raw)
	if err != nil || len(raw) > 2048 {
		return p, denied
	}
	for k, v := range values {
		if len(v) != 1 || v[0] == "" {
			return p, denied
		}
		switch k {
		case "cursor":
			data, err := base64.RawURLEncoding.Strict().DecodeString(v[0])
			if err != nil || len(values) != 1 || len(data) < s.vault.Overhead() {
				return p, denied
			}
			plain, err := s.vault.Open(nil, nil, data, binding)
			if err != nil || json.Unmarshal(plain, &p) != nil || p.High > high {
				return p, denied
			}
		case "limit":
			p.Limit, err = strconv.Atoi(v[0])
		case "source":
			p.Source, err = strconv.ParseUint(v[0], 10, 64)
			if p.Source == 0 {
				return p, denied
			}
		case "from":
			p.From, err = time.Parse(time.RFC3339Nano, v[0])
		case "to":
			p.To, err = time.Parse(time.RFC3339Nano, v[0])
		default:
			return p, denied
		}
		if err != nil {
			return p, denied
		}
	}
	if !values.Has("from") && !values.Has("cursor") {
		p.From = p.To.Add(-24 * time.Hour)
	}
	p.From, p.To = p.From.UTC(), p.To.UTC()
	if p.Limit < 1 || p.Limit > 100 || p.From.Year() < 1000 || p.To.Year() > 9999 || !p.From.Before(p.To) || p.To.Sub(p.From) > 7*24*time.Hour {
		return p, denied
	}
	return p, nil
}

func (s *Server) events(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	session := s.sessionDigest(cookie(r, sessionCookie))
	high, err := s.watermark(ctx, session)
	if err != nil {
		reply(w, nil, err)
		return
	}
	binding := append(append(s.binding(), "/events/v1/"...), session...)
	p, err := s.pageParams(r.URL.RawQuery, binding, high)
	if err != nil {
		w.WriteHeader(400)
		return
	}
	query := `SELECT revision,source_id,observed_at,received_at,linux_arch,logical_cpus,pending,quarantined,refused,memory_total_mib,memory_available_mib,spool_total_mib,spool_available_mib
 FROM heartbeats WHERE workspace_id=? AND location_id=? AND received_at>=? AND received_at<? AND revision<=?`
	args := []any{s.workspace, s.location, p.From, p.To, p.High}
	if p.Source != 0 {
		query += " AND source_id=?"
		args = append(args, p.Source)
	}
	if !p.Before.IsZero() {
		query += " AND (received_at<? OR (received_at=? AND revision<?))"
		args = append(args, p.Before, p.Before, p.Revision)
	}
	rows, err := s.db.QueryContext(ctx, query+" ORDER BY received_at DESC,revision DESC LIMIT ?", append(args, p.Limit+1)...)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	result := struct {
		Events []observation `json:"events"`
		Next   string        `json:"next,omitempty"`
		High   uint64        `json:"revision,string"`
	}{Events: make([]observation, 0, p.Limit), High: p.High}
	for rows.Next() {
		if len(result.Events) == p.Limit {
			last := result.Events[p.Limit-1]
			p.Before, p.Revision = last.Received, last.Revision
			data, err := json.Marshal(p)
			if err != nil {
				reply(w, nil, err)
				return
			}
			result.Next = base64.RawURLEncoding.EncodeToString(s.vault.Seal(nil, nil, data, binding))
			break
		}
		var e observation
		if err := rows.Scan(&e.Revision, &e.Source, &e.Observed, &e.Received, &e.Arch, &e.CPUs, &e.Pending, &e.Quarantined, &e.Refused, &e.MemoryTotal, &e.MemoryAvailable, &e.SpoolTotal, &e.SpoolAvailable); err != nil {
			reply(w, nil, err)
			return
		}
		e.EventID = events.Reference(s.workspace, s.location, events.Heartbeat, e.Revision)
		result.Events = append(result.Events, e)
	}
	reply(w, result, rows.Err())
}

// A stream is only an invalidation hint. Clients fetch the bounded event page
// after refresh, including when a reconnect skipped multiple revisions.
func (s *Server) stream(w http.ResponseWriter, r *http.Request) {
	select {
	case s.streams <- struct{}{}:
		defer func() { <-s.streams }()
	default:
		reply(w, nil, throttled)
		return
	}
	resume := r.Header.Get("Last-Event-ID")
	var last uint64
	if resume != "" {
		n, err := strconv.ParseUint(resume, 10, 64)
		if err != nil {
			w.WriteHeader(400)
			return
		}
		last = n
	}
	session := s.sessionDigest(cookie(r, sessionCookie))
	ctx, cancel := context.WithTimeout(r.Context(), time.Minute)
	defer cancel()
	controller := http.NewResponseController(w)
	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()
	for first := true; ; first = false {
		poll, stop := context.WithTimeout(ctx, 3*time.Second)
		high, err := s.watermark(poll, session)
		stop()
		if err != nil {
			if first {
				reply(w, nil, err)
			}
			return
		}
		if first {
			w.Header().Set("Content-Type", "text/event-stream")
		}
		if controller.SetWriteDeadline(time.Now().Add(5*time.Second)) != nil {
			return
		}
		if high != last || (first && resume == "") {
			_, err = fmt.Fprintf(w, "id: %d\nevent: refresh\ndata: {}\n\n", high)
			last = high
		} else {
			_, err = fmt.Fprint(w, ": keep-alive\n\n")
		}
		if err != nil || controller.Flush() != nil {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

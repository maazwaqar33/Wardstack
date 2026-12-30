// Package heartbeat implements the v1 single-event agent endpoint.
package heartbeat

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/netip"
	"time"
)

var (
	ErrDenied   = errors.New("source not registered")
	ErrReadings = errors.New("sample exceeds approved readings")
	ErrConflict = errors.New("event ID already used")
)

type Event struct {
	ID       [16]byte
	Observed time.Time
	Sample   *Sample
}

type Recorder interface {
	Record(context.Context, [32]byte, Event) error
}

type Handler struct {
	Store  Recorder
	Permit func(netip.Addr) bool
	Now    func() time.Time
}

func parse(r io.Reader, now time.Time) (Event, error) {
	var event Event
	// Match exact keys once. The default struct decoder accepts duplicates and
	// case-insensitive fields, which could make different parsers disagree.
	invalid := errors.New("invalid heartbeat")
	decoder := json.NewDecoder(r)
	token, err := decoder.Token()
	if err != nil || token != json.Delim('{') {
		return event, invalid
	}
	var id string
	var observed time.Time
	var gotID, gotTime bool
	for decoder.More() {
		key, err := decoder.Token()
		if err != nil {
			return event, invalid
		}
		switch key {
		case "event_id":
			if gotID || decoder.Decode(&id) != nil {
				return event, invalid
			}
			gotID = true
		case "observed_at":
			if gotTime || decoder.Decode(&observed) != nil {
				return event, invalid
			}
			gotTime = true
		default:
			return event, invalid
		}
	}
	end, err := decoder.Token()
	if err != nil || end != json.Delim('}') || !gotTime || !gotID || decoder.Decode(new(any)) != io.EOF {
		return event, invalid
	}
	if len(id) != 32 {
		return event, invalid
	}
	if _, err := hex.Decode(event.ID[:], []byte(id)); err != nil || event.ID == [16]byte{} {
		return event, invalid
	}
	event.Observed = observed.UTC().Truncate(time.Microsecond)
	if event.Observed.Before(now.Add(-2*time.Minute)) || event.Observed.After(now.Add(5*time.Second)) {
		return event, invalid
	}
	return event, nil
}

func (h Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if (r.URL.Path != "/v1/heartbeat" && r.URL.Path != "/v1/samples") || r.URL.RawQuery != "" {
		w.WriteHeader(404)
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		w.WriteHeader(405)
		return
	}
	addr, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil || r.TLS == nil || len(r.TLS.VerifiedChains) == 0 || len(r.TLS.VerifiedChains[0]) == 0 {
		w.WriteHeader(403)
		return
	}
	if !h.Permit(addr.Addr().Unmap()) {
		w.Header().Set("Retry-After", "1")
		w.WriteHeader(429)
		return
	}
	if r.Header.Get("Content-Type") != "application/json" || r.Header.Get("Content-Encoding") != "" {
		w.WriteHeader(415)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1024)
	decode := parse
	if r.URL.Path == "/v1/samples" {
		decode = parseSample
	}
	// A broken upload is retryable. Only a complete invalid body is a
	// permanent rejection that may be quarantined by the sender.
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			w.WriteHeader(400)
		} else {
			w.WriteHeader(503)
		}
		return
	}
	event, err := decode(bytes.NewReader(body), h.Now())
	if errors.Is(err, errClockAhead) {
		w.Header().Set("Retry-After", "30")
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	if err != nil {
		w.WriteHeader(400)
		return
	}
	cert := sha256.Sum256(r.TLS.VerifiedChains[0][0].Raw)
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	err = h.Store.Record(ctx, cert, event)
	switch {
	case err == nil:
		w.WriteHeader(204)
	case errors.Is(err, ErrDenied):
		w.WriteHeader(403)
	case errors.Is(err, ErrReadings):
		w.WriteHeader(http.StatusUnprocessableEntity)
	case errors.Is(err, ErrConflict):
		w.WriteHeader(409)
	default:
		w.Header().Set("Retry-After", "5")
		w.WriteHeader(503)
	}
}

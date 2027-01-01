// Package gomonitor records explicit, coded application events in a bounded
// memory queue. The host owns delivery, retention and shutdown.
package gomonitor

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"math/rand/v2"
	"regexp"
	"strconv"
	"sync"
	"time"
)

var (
	invalid        = errors.New("invalid Go monitoring policy or queue capacity")
	releasePattern = regexp.MustCompile(`^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$`)
	tracePattern   = regexp.MustCompile(`^[0-9a-f]{32}$`)
)

type policy struct {
	project, service              uint16
	environment, release, runtime string
	approved                      bool
	kinds                         []string
	percent                       int
}

// Read exact field names once. A null sampling percentage must never
// silently become zero, and a repeated approval cannot override an earlier one.
func parsePolicy(raw []byte) (policy, error) {
	var p policy
	if len(raw) > 2048 {
		return p, invalid
	}
	fields := map[string]any{"project": &p.project, "service": &p.service, "environment": &p.environment, "release": &p.release,
		"runtime": &p.runtime, "approved": &p.approved, "samplePercent": &p.percent, "kinds": &p.kinds}
	d := json.NewDecoder(bytes.NewReader(raw))
	first, err := d.Token()
	if err != nil || first != json.Delim('{') {
		return p, invalid
	}
	for d.More() {
		token, err := d.Token()
		key, ok := token.(string)
		var value json.RawMessage
		if err != nil || !ok || fields[key] == nil || d.Decode(&value) != nil || string(value) == "null" || json.Unmarshal(value, fields[key]) != nil {
			return p, invalid
		}
		delete(fields, key)
	}
	end, err := d.Token()
	if err != nil || end != json.Delim('}') || len(fields) != 0 || d.Decode(new(any)) != io.EOF {
		return p, invalid
	}
	if p.project == 0 || p.service == 0 || p.runtime != "go" || !p.approved || p.percent < 0 || p.percent > 100 ||
		!releasePattern.MatchString(p.release) || len(p.kinds) == 0 {
		return p, invalid
	}
	switch p.environment {
	case "production", "development", "staging":
	default:
		return p, invalid
	}
	return p, nil
}

// Counts describe admissions and losses in one monitor instance. A drained
// event has left this queue, without implying delivery to any other system.
type Counts struct {
	Accepted, Dropped, Suppressed, SampledOut, Invalid, Full, Drained uint64
	LastAttempt, LastAccepted                                         int64
	Pending                                                           int
	Disabled                                                          bool
}

type Monitor struct {
	mu      sync.Mutex
	config  policy
	allowed map[string]bool
	queue   chan []byte
	counts  Counts
}

// New accepts a private Project setup policy for a single Go service.
// No files, transport, background goroutines or runtime hooks are installed.
func New(raw []byte, capacity int) (*Monitor, error) {
	p, err := parsePolicy(raw)
	if err != nil || capacity < 1 || capacity > 4096 {
		return nil, invalid
	}
	allowed := map[string]bool{}
	for _, kind := range p.kinds {
		switch kind {
		case "error", "span", "log", "job", "uptime", "deploy":
		default:
			return nil, invalid
		}
		if allowed[kind] {
			return nil, invalid
		}
		allowed[kind] = true
	}
	return &Monitor{config: p, allowed: allowed, queue: make(chan []byte, capacity)}, nil
}

func (m *Monitor) Counts() Counts {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.counts
	c.Pending = len(m.queue)
	return c
}

// Revoke stops future admission. Explicitly drain or discard previously
// admitted lines according to the deployment's retention rules.
func (m *Monitor) Revoke() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.counts.Disabled = true
}

// TryRead transfers one compact newline-terminated JSON event to the caller.
func (m *Monitor) TryRead() ([]byte, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	select {
	case data := <-m.queue:
		m.counts.Drained++
		return data, true
	default:
		return nil, false
	}
}

func (m *Monitor) record(operation uint16, kind, trace string, fields map[string]any, valid bool) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := &m.counts
	at := time.Now().UnixMilli()
	c.LastAttempt = at
	if c.Disabled || !m.allowed[kind] {
		c.Suppressed++
		c.Dropped++
		return false
	}
	if !valid || operation == 0 || at < 946684800000 || at >= 4102444800000 ||
		(trace != "" && (len(trace) != 32 || !tracePattern.MatchString(trace) || trace == "00000000000000000000000000000000")) {
		c.Invalid++
		c.Dropped++
		return false
	}
	if kind != "job" && kind != "uptime" && kind != "deploy" {
		fraction := rand.Float64()
		if trace != "" {
			prefix, _ := strconv.ParseUint(trace[:8], 16, 32)
			fraction = float64(prefix) / 4294967296
		}
		if fraction*100 >= float64(m.config.percent) {
			c.SampledOut++
			c.Dropped++
			return false
		}
	}
	fields["project"] = m.config.project
	fields["environment"] = m.config.environment
	fields["release"] = m.config.release
	fields["runtime"] = "go"
	fields["at"] = at
	fields["operation"] = operation
	fields["kind"] = kind
	if trace != "" {
		fields["trace"] = trace
	}
	line, err := json.Marshal(fields)
	if err != nil || len(line) >= 2048 {
		c.Invalid++
		c.Dropped++
		return false
	}
	select {
	case m.queue <- append(line, '\n'):
		c.Accepted++
		c.LastAccepted = at
		return true
	default:
		c.Full++
		c.Dropped++
		return false
	}
}

// Frame uses a private symbol alias and a positive source line number.
type Frame struct {
	Symbol uint16
	Line   uint32
}

// Fault accepts only predefined codes. Never pass an error message.
func (m *Monitor) Fault(operation uint16, fault string, frames []Frame, trace string) bool {
	valid := len(frames) <= 12
	switch fault {
	case "TypeError", "RangeError", "SyntaxError", "Timeout", "Exception", "Http4xx", "Http5xx", "RequestFailed":
	default:
		valid = false
	}
	pairs := make([][2]uint32, 0, 12)
	if valid {
		for _, f := range frames {
			if f.Symbol == 0 || f.Line == 0 || f.Line > 10000000 {
				valid = false
				break
			}
			pairs = append(pairs, [2]uint32{uint32(f.Symbol), f.Line})
		}
	}
	return m.record(operation, "error", trace, map[string]any{"fault": fault, "frames": pairs}, valid)
}

func (m *Monitor) Log(operation uint16, level string, code uint16, trace string) bool {
	valid := code > 0 && (level == "info" || level == "warn" || level == "error")
	return m.record(operation, "log", trace, map[string]any{"level": level, "code": code}, valid)
}

func (m *Monitor) Span(operation uint16, category string, elapsed time.Duration, trace string) bool {
	valid := elapsed >= 0 && elapsed <= 24*time.Hour && (category == "http" || category == "db" || category == "work" || category == "render")
	return m.record(operation, "span", trace, map[string]any{"category": category, "ms": elapsed.Round(time.Millisecond).Milliseconds()}, valid)
}

func (m *Monitor) Check(operation uint16, kind string, elapsed time.Duration, ok bool) bool {
	valid := (kind == "job" || kind == "uptime") && elapsed >= 0 && elapsed <= 24*time.Hour
	return m.record(operation, kind, "", map[string]any{"ok": ok, "ms": elapsed.Round(time.Millisecond).Milliseconds()}, valid)
}

func (m *Monitor) Deploy(operation uint16) bool {
	return m.record(operation, "deploy", "", map[string]any{}, true)
}

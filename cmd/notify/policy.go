package main

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"os"
	"strconv"
	"strings"
	"time"
)

// Quiet hours only defer medium priority claims. All workers serving a
// location must share the same route settings and UTC clock.
type policy struct {
	start, end int
	fallback   string
	attempt    int
}

func loadPolicy(primary string) (policy, error) {
	var p policy
	if value := os.Getenv("WARDSTACK_QUIET_UTC"); value != "" {
		a, b, ok := strings.Cut(value, "-")
		start, e1 := time.Parse("15:04", a)
		end, e2 := time.Parse("15:04", b)
		if !ok || e1 != nil || e2 != nil || start.Equal(end) || start.Format("15:04") != a || end.Format("15:04") != b {
			return p, errors.New("expected distinct UTC times HH:MM-HH:MM")
		}
		p.start = start.Hour()*60 + start.Minute()
		p.end = end.Hour()*60 + end.Minute()
	}
	p.fallback = os.Getenv("WARDSTACK_SMTP_ESCALATE_TO")
	when := os.Getenv("WARDSTACK_ESCALATE_ATTEMPT")
	if p.fallback != "" || when != "" {
		n, err := strconv.Atoi(when)
		if err != nil || n < 2 || n > maxAttempts || strconv.Itoa(n) != when ||
			!mailbox(p.fallback) || strings.EqualFold(p.fallback, primary) {
			return p, errors.New("configure a distinct escalation mailbox and attempt from 2 to 5")
		}
		p.attempt = n
	}
	return p, nil
}

func (p policy) quiet(now time.Time) bool {
	now = now.UTC()
	minute := now.Hour()*60 + now.Minute()
	if p.start > p.end {
		return minute >= p.start || minute < p.end
	}
	return minute >= p.start && minute < p.end
}

func (p policy) route(r relay, j job) relay {
	if p.attempt != 0 && j.attempt >= p.attempt {
		r.to = p.fallback
	}
	return r
}

// Report one outstanding failure periodically, including after worker restart.
// Reporting through the failing SMTP connection would hide persistent outages.
func (q queue) reportFailure(ctx context.Context) error {
	check, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	var id uint64
	err := q.db.QueryRowContext(check, `SELECT id FROM incidents WHERE workspace_id=? AND location_id=?
 AND notify_state='failed'`+active+` ORDER BY notify_updated_at DESC,id DESC LIMIT 1`, q.workspace, q.location).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return errors.New("cannot inspect outstanding delivery failures")
	}
	log.Printf("unresolved delivery failure for incident %d, inspect Notification delivery", id)
	return nil
}

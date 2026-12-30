package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"os"
	"strconv"
	"strings"
	"time"
)

// Quiet hours only defer medium priority claims. All workers serving a
// location must share the same route settings and UTC clock.
type policy struct {
	start, end     int
	fallback       string
	attempt        int
	recipients     []string
	unacknowledged string
	minutes        int
	hook           *webhook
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
	if primary == "" {
		for _, key := range []string{"WARDSTACK_SMTP_ESCALATE_TO", "WARDSTACK_ESCALATE_ATTEMPT", "WARDSTACK_SMTP_ADDITIONAL", "WARDSTACK_UNACK_TO", "WARDSTACK_UNACK_MINUTES"} {
			if os.Getenv(key) != "" {
				return p, errors.New("mail recipients and acknowledgement escalation require a mail relay")
			}
		}
		return p, nil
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
	p.recipients = []string{primary}
	if extra := os.Getenv("WARDSTACK_SMTP_ADDITIONAL"); extra != "" {
		seen := map[string]bool{strings.ToLower(primary): true, strings.ToLower(p.fallback): true}
		for _, value := range strings.Split(extra, ",") {
			address := strings.Trim(value, " ")
			key := strings.ToLower(address)
			if !mailbox(address) || seen[key] || len(p.recipients) >= 8 {
				return p, errors.New("configure up to seven distinct additional recipients, excluding primary and fallback")
			}
			seen[key] = true
			p.recipients = append(p.recipients, address)
		}
	}
	p.unacknowledged = os.Getenv("WARDSTACK_UNACK_TO")
	delay := os.Getenv("WARDSTACK_UNACK_MINUTES")
	if p.unacknowledged != "" || delay != "" {
		n, err := strconv.Atoi(delay)
		if err != nil || n < 1 || n > 1440 || strconv.Itoa(n) != delay || !mailbox(p.unacknowledged) || strings.EqualFold(p.fallback, p.unacknowledged) {
			return p, errors.New("set a distinct acknowledgement escalation mailbox and delay of 1 to 1440 minutes")
		}
		for _, address := range p.recipients {
			if strings.EqualFold(address, p.unacknowledged) {
				return p, errors.New("acknowledgement escalation must use a separate mailbox")
			}
		}
		p.minutes = n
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

// A slot identifies a delivery within an incident. Match by approved address
// across configuration reorderings. Never substitute a new occupant of a slot.
func (p policy) binding(j job, recipient int, address string) [32]byte {
	if recipient == 1 {
		address = fmt.Sprintf("%s/%s/%d", address, p.fallback, p.attempt)
	}
	return sha256.Sum256([]byte(fmt.Sprintf("%d/%d/%d/%s", j.workspace, j.location, j.id, address)))
}

func (p policy) destination(j job, digest []byte) string {
	if len(digest) != sha256.Size && !(j.recipient == 1 && digest == nil) {
		return ""
	}
	if j.recipient == webhookRecipient {
		if p.hook == nil || p.hook.binding(j) != [32]byte(digest) {
			return ""
		}
		return p.hook.endpoint
	}
	if len(p.recipients) == 0 {
		return ""
	}
	if j.recipient == escalation {
		if p.minutes == 0 || p.binding(j, escalation, p.unacknowledged) != [32]byte(digest) {
			return ""
		}
		return p.unacknowledged
	}
	if j.recipient == 1 {
		if digest != nil && p.binding(j, 1, p.recipients[0]) != [32]byte(digest) {
			return ""
		}
		if p.attempt != 0 && j.attempt >= p.attempt {
			return p.fallback
		}
		return p.recipients[0]
	}
	for _, address := range p.recipients[1:] {
		if p.binding(j, j.recipient, address) == [32]byte(digest) {
			return address
		}
	}
	return ""
}

// Report one outstanding failure periodically, including after worker restart.
// Reporting through the failing SMTP connection would hide persistent outages.
func (q queue) reportFailure(ctx context.Context) error {
	check, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	var id uint64
	err := q.db.QueryRowContext(check, `SELECT id FROM incidents i WHERE workspace_id=? AND location_id=?
 AND (notify_state='failed' OR EXISTS (SELECT 1 FROM notification_webhooks h
 WHERE h.workspace_id=i.workspace_id AND h.location_id=i.location_id AND h.incident_id=i.id AND h.delivery_state='failed')
 OR EXISTS (SELECT 1 FROM notification_escalations e
 WHERE e.workspace_id=i.workspace_id AND e.location_id=i.location_id AND e.incident_id=i.id AND e.stopped_at IS NULL AND e.delivery_state='failed')
 OR EXISTS (SELECT 1 FROM notification_recipients r
 WHERE r.workspace_id=i.workspace_id AND r.location_id=i.location_id AND r.incident_id=i.id AND r.delivery_state='failed'))`+active+`
 ORDER BY notify_updated_at DESC,id DESC LIMIT 1`, q.workspace, q.location).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return errors.New("cannot inspect outstanding delivery failures")
	}
	log.Printf("unresolved delivery failure for incident %d, inspect Notification delivery", id)
	return nil
}

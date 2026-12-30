// Package events projects retained Wardstack evidence into a versioned,
// read-only event format. No normalized copy outlives the original record.
package events

import (
	"database/sql"
	"fmt"
	"strconv"
	"strings"
	"time"
)

const (
	Heartbeat = "heartbeat"
	GapOpened = "gap.opened"
	GapClosed = "gap.closed"
	Audit     = "access.audit"
	Snapshot  = "accounts.snapshot"
	Delivery  = "notification.finished"
)

// Scope and database keys are decimal strings on the wire, including on
// browsers where a 64-bit integer cannot be represented exactly.
type Record struct {
	Version   int        `json:"version"`
	ID        string     `json:"id"`
	Workspace uint64     `json:"workspace,string"`
	Location  uint64     `json:"location,string"`
	Source    *uint64    `json:"source,string,omitempty"`
	Type      string     `json:"type"`
	Recorded  time.Time  `json:"recorded_at"`
	Observed  *time.Time `json:"observed_at,omitempty"`
	Outcome   string     `json:"outcome"`
	Action    string     `json:"action"`
	Evidence  Evidence   `json:"evidence"`
}

type Evidence struct {
	Collection  string     `json:"collection"`
	Key         uint64     `json:"key,string"`
	Pending     *uint32    `json:"pending,omitempty"`
	LastSeen    *time.Time `json:"last_seen,omitempty"`
	RuleVersion uint16     `json:"rule_version,omitempty"`
	Incomplete  *bool      `json:"incomplete,omitempty"`
	Incident    uint64     `json:"incident,string,omitempty"`
	Route       string     `json:"route,omitempty"`
	Attempt     int        `json:"attempt,omitempty"`
}

func Reference(workspace, location uint64, kind string, key uint64) string {
	return fmt.Sprintf("ws1:%d:%d:%s:%d", workspace, location, kind, key)
}

// Never derive query scope from an ID. Only accept canonical references
// for the installation and a known event type.
func ParseReference(id string, workspace, location uint64) (string, uint64, bool) {
	parts := strings.Split(id, ":")
	if len(parts) != 5 || !Known(parts[3]) {
		return "", 0, false
	}
	n, err := strconv.ParseUint(parts[4], 10, 64)
	return parts[3], n, err == nil && n != 0 && Reference(workspace, location, parts[3], n) == id
}

func (r *Record) read(rows *sql.Rows) error {
	e := &r.Evidence
	fields := []any{&e.Key, &r.Recorded, &r.Source}
	var resolution *string
	switch r.Type {
	case Heartbeat:
		fields = append(fields, &r.Observed, &e.Pending)
	case GapOpened:
		fields = append(fields, &e.LastSeen, &e.RuleVersion)
	case GapClosed:
		fields = append(fields, &resolution, &e.RuleVersion)
	case Audit:
		fields = append(fields, &r.Action)
	case Snapshot:
		fields = append(fields, &r.Observed, &r.Action, &e.Incomplete)
	case Delivery:
		fields = append(fields, &r.Action, &e.Incident, &e.Route, &e.Attempt)
	}
	if err := rows.Scan(fields...); err != nil {
		return err
	}
	r.ID = Reference(r.Workspace, r.Location, r.Type, e.Key)
	r.Outcome = "recorded"
	switch r.Type {
	case Heartbeat:
		r.Action, r.Outcome = "received", "success"
	case GapOpened:
		r.Action, r.Outcome = "missing", "attention"
	case GapClosed:
		r.Action, r.Outcome = "unknown", "unknown"
		if resolution != nil {
			switch *resolution {
			case "reporting":
				r.Action, r.Outcome = "reporting", "success"
			case "revoked", "rotated":
				r.Action, r.Outcome = *resolution, "recorded"
			}
		}
	case Audit:
		r.Action = AuditOperation(r.Action)
		switch r.Action {
		case "access.denied", "enrollment.denied":
			r.Outcome = "failure"
		case "authentication.started":
			r.Outcome = "pending"
		case "login", "operator.login", "enrollment.accepted":
			r.Outcome = "success"
		case "review.flag", "inventory.follow_up", "accounts.follow_up":
			r.Outcome = "attention"
		case "other":
			r.Outcome = "unknown"
		}
	case Snapshot:
		if r.Action != "compared" && r.Action != "baseline" {
			e.Incomplete = nil
		}
		switch r.Action {
		case "baseline", "compared":
			r.Outcome = "success"
			if e.Incomplete != nil && *e.Incomplete {
				r.Outcome = "attention"
			}
		case "gap", "missing", "stale":
			r.Outcome = "attention"
		case "invalid":
			r.Outcome = "failure"
		default:
			r.Action, r.Outcome = "unknown", "unknown"
		}
	case Delivery:
		switch r.Action {
		case "accepted":
			r.Outcome = "success"
		case "retrying":
			r.Outcome = "pending"
		case "failed":
			r.Outcome = "failure"
		case "interrupted":
			r.Outcome = "unknown"
		default:
			r.Action, r.Outcome = "unknown", "unknown"
		}
	}
	return nil
}

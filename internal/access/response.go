package access

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// This is a description of a hypothetical response. It carries no command,
// authorization token or executable payload. Scope comes from the parent case.
type responsePreview struct {
	Policy    int       `json:"policy_version"`
	Checked   time.Time `json:"checked_at"`
	Execution bool      `json:"execution_enabled"`
	Status    string    `json:"status"`
	Proposal  string    `json:"proposal"`
	Reason    string    `json:"reason"`
	Impact    string    `json:"impact"`
	Rollback  string    `json:"rollback"`
	Verify    string    `json:"verify"`
}

func (s *Server) previewResponse(ctx context.Context, tx *sql.Tx, c incident, records []evidence) (responsePreview, error) {
	p := responsePreview{
		Policy: 1, Checked: time.Now().UTC(), Status: "unavailable",
		Proposal: "No response proposed", Impact: "No change to the source or account.",
		Rollback: "Nothing to undo.", Verify: "Check the latest incident evidence.",
	}
	switch {
	case c.State == "blocked":
		p.Status, p.Reason = "inactive", "Review is blocked. Resume review to refresh the response preview."
		return p, nil
	case c.State != "open" && c.State != "investigating":
		p.Status, p.Reason = "inactive", "This incident is closed."
		return p, nil
	case c.RuleVersion != 1:
		p.Reason = "This rule version has no response policy."
		return p, nil
	case c.Rule == "access_denials":
		// These events identify a location, never the person behind a denial.
		// The installation's only owner and its recovery access must stay available.
		p.Status, p.Proposal = "protected", "Temporary sign-in restriction"
		p.Reason = "Location-wide denials cannot identify a single account. The sole owner and recovery access are protected."
		p.Impact = "A restriction could lock the owner out of this installation."
		p.Verify = "Review denied operations with the owner before attributing them."
		return p, nil
	case c.Source == 0 || len(records) == 0 || uint64(len(records)) != c.Hits:
		p.Reason = "The source or part of the supporting evidence is missing."
		return p, nil
	}
	latest := records[0]
	var current bool
	switch c.Rule {
	case "signal_gap":
		if latest.Closed != nil {
			p.Status, p.Reason = "inactive", "This reporting gap has ended."
			return p, nil
		}
		err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sources s
 JOIN signal_gaps g USING (workspace_id,location_id,source_id,cert_sha256)
 WHERE s.workspace_id=? AND s.location_id=? AND s.source_id=? AND s.revoked_at IS NULL
 AND g.active=1 AND g.opened_at=? AND s.last_seen<=UTC_TIMESTAMP(6)-INTERVAL 120 SECOND)`,
			s.workspace, s.location, c.Source, c.Bucket).Scan(&current)
		if err != nil {
			return p, err
		}
		if !current {
			p.Reason = "The same enrolled agent and open gap could not be confirmed."
			return p, nil
		}
		p.Status, p.Proposal = "preview", "Request one agent check-in"
		p.Reason = "The reporting gap is still open for this agent."
		p.Impact = "One extra heartbeat could end the gap. An offline agent may not respond."
		p.Rollback = "Cancel before sending. A received heartbeat stays in history."
		p.Verify = "Look for a fresh heartbeat and a closed gap on this source."
	case "queue_backlog":
		if latest.Revision == nil || latest.Pending == nil || *latest.Pending < 60 {
			p.Reason = "The latest queue reading is incomplete."
			return p, nil
		}
		// A buffered delivery can be newer by receipt but older by observation.
		err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sources s
 JOIN heartbeats h USING (workspace_id,location_id,source_id)
 WHERE s.workspace_id=? AND s.location_id=? AND s.source_id=? AND s.revoked_at IS NULL
 AND h.revision=? AND h.observed_at=s.last_seen AND h.observed_at>UTC_TIMESTAMP(6)-INTERVAL 120 SECOND)`,
			s.workspace, s.location, c.Source, *latest.Revision).Scan(&current)
		if err != nil {
			return p, err
		}
		if !current {
			p.Reason = "The queue reading is stale, superseded or no longer tied to an active source."
			return p, nil
		}
		p.Status, p.Proposal = "preview", "Retry one queue batch"
		p.Reason = fmt.Sprintf("The agent reported %d pending samples.", *latest.Pending)
		p.Impact = fmt.Sprintf("Up to %d delivery attempts could add network load and bring older events into view.", min(*latest.Pending, 64))
		p.Rollback = "Stop further attempts. Accepted events cannot be recalled."
		p.Verify = "Compare the next pending count and check for new quarantined or refused samples."
	default:
		p.Reason = "No policy matches this type of incident."
	}
	return p, nil
}

package access

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// These are boundaries on a proposal. The current evidence does not
// enumerate administrator accounts, recovery credentials or service owners.
type responseSafeguards struct {
	LastAdministrator   string `json:"last_administrator"`
	EmergencyAccess     string `json:"emergency_access"`
	ServiceDependencies string `json:"service_dependencies"`
	Evidence            string `json:"evidence"`
}

func previewSafeguards(c incident, count int) responseSafeguards {
	g := responseSafeguards{LastAdministrator: "unknown", EmergencyAccess: "unknown", ServiceDependencies: "unknown"}
	// Keep identity protections even when evidence has expired or the
	// incident cannot be reviewed. Operators do not replace the sole owner.
	if c.Rule == "access_denials" {
		g.LastAdministrator, g.EmergencyAccess = "protected", "protected"
	} else if c.RuleVersion == 1 && c.Source != 0 && (c.Rule == "signal_gap" || c.Rule == "queue_backlog") {
		// These proposals describe agent traffic only. They never change
		// permissions, recovery access or service configuration.
		g.LastAdministrator, g.EmergencyAccess, g.ServiceDependencies = "out_of_scope", "out_of_scope", "out_of_scope"
	}
	switch {
	case count == 0:
		g.Evidence = "missing"
	case uint64(count) != c.Hits:
		g.Evidence = "partial"
	case c.State != "open" && c.State != "investigating":
		g.Evidence = "inactive"
	case c.RuleVersion != 1:
		g.Evidence = "unsupported"
	case c.Rule == "access_denials":
		g.Evidence = "unattributed"
	case c.Rule == "signal_gap" || c.Rule == "queue_backlog":
		// Only the scoped database checks below can establish freshness.
		g.Evidence = "unconfirmed"
	default:
		g.Evidence = "unsupported"
	}
	return g
}

// This is a description of a hypothetical response. It carries no command,
// authorization token or executable payload. Scope comes from the parent case.
type responsePreview struct {
	Policy     int                `json:"policy_version"`
	Safeguards responseSafeguards `json:"safeguards"`
	Checked    time.Time          `json:"checked_at"`
	Execution  bool               `json:"execution_enabled"`
	Status     string             `json:"status"`
	Proposal   string             `json:"proposal"`
	Reason     string             `json:"reason"`
	Impact     string             `json:"impact"`
	Rollback   string             `json:"rollback"`
	Verify     string             `json:"verify"`
}

func (s *Server) previewResponse(ctx context.Context, tx *sql.Tx, c incident, records []evidence) (responsePreview, error) {
	p := responsePreview{
		Policy: 2, Safeguards: previewSafeguards(c, len(records)), Checked: time.Now().UTC(), Status: "unavailable",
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
		p.Reason = "These denials identify a location only. The affected account and its service dependencies are unknown."
		p.Impact = "A restriction could lock the owner out of this installation."
		p.Verify = "Review the denied operations with the owner. Preserve emergency access and check which services rely on the account."
		return p, nil
	case c.Source == 0:
		p.Reason = "The incident has no source to check."
		p.Verify = "Confirm the source in the incident evidence."
		return p, nil
	case len(records) == 0 || uint64(len(records)) != c.Hits:
		p.Reason = fmt.Sprintf("The detail contains %d of %d matching records.", len(records), c.Hits)
		p.Verify = "Review evidence coverage and retention. The detail can show up to 25 records."
		return p, nil
	}
	// A matching row count alone does not establish usable evidence.
	for _, record := range records {
		if record.Kind != c.Rule || record.EventID == "" || record.At.IsZero() {
			p.Reason = "A supporting observation could not be identified."
			return p, nil
		}
		if c.Rule == "queue_backlog" && (record.Revision == nil || *record.Revision == 0 || record.Pending == nil || *record.Pending < 60) {
			p.Reason = "A queue observation lacks a qualifying count or revision."
			return p, nil
		}
	}
	latest := records[0]
	var current bool
	switch c.Rule {
	case "signal_gap":
		if latest.Closed != nil {
			p.Safeguards.Evidence = "inactive"
			p.Status, p.Reason = "inactive", "This reporting gap has ended."
			return p, nil
		}
		if latest.LastSeen == nil || latest.LastSeen.IsZero() || len(records) != 1 {
			p.Reason = "The gap needs one opening record and a last heartbeat."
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
			p.Verify = "Check the current enrollment and the latest heartbeat."
			return p, nil
		}
		p.Safeguards.Evidence = "current"
		p.Status, p.Proposal = "preview", "Request one agent check-in"
		p.Reason = "The reporting gap is still open for this agent."
		p.Impact = "One extra heartbeat could end the gap. An offline agent may not respond."
		p.Rollback = "Cancel before sending. A received heartbeat stays in history."
		p.Verify = "Look for a fresh heartbeat and a closed gap on this source."
	case "queue_backlog":
		// A buffered delivery can be newer by receipt but older by observation.
		err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sources s
 JOIN heartbeats h USING (workspace_id,location_id,source_id)
 WHERE s.workspace_id=? AND s.location_id=? AND s.source_id=? AND s.revoked_at IS NULL
 AND h.revision=? AND h.observed_at=s.last_seen AND h.observed_at<=UTC_TIMESTAMP(6)
 AND h.observed_at>UTC_TIMESTAMP(6)-INTERVAL 120 SECOND)`,
			s.workspace, s.location, c.Source, *latest.Revision).Scan(&current)
		if err != nil {
			return p, err
		}
		if !current {
			p.Reason = "The queue reading is outside the freshness window, superseded or no longer tied to an active source."
			p.Verify = "Check the latest pending count and active enrollment."
			return p, nil
		}
		p.Safeguards.Evidence = "current"
		p.Status, p.Proposal = "preview", "Retry one queue batch"
		p.Reason = fmt.Sprintf("The agent reported %d pending samples.", *latest.Pending)
		p.Impact = fmt.Sprintf("Up to %d delivery attempts could add network load and bring older events into view.", min(*latest.Pending, 64))
		p.Rollback = "Stop further attempts. Accepted events cannot be recalled."
		p.Verify = "Check service capacity first. Compare the next pending count and any quarantined or refused samples."
	default:
		p.Reason = "No policy matches this type of incident."
	}
	return p, nil
}

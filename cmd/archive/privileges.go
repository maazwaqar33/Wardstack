package main

import (
	"context"
	"database/sql"
	"strconv"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/reviewzone"
)

// One cache per section. Only validated IANA names can enter it.
type archiveZones map[string]bool

func (zones archiveZones) validRow(table string, v [][]byte) bool {
	switch table {
	case "retention_state":
		return validRetentionRow(v)
	case "privilege_reviews", "privilege_history":
		// Both tables begin with the same four scoped IDs and version.
		for _, raw := range v[:5] {
			n, err := strconv.ParseUint(string(raw), 10, 64)
			if err != nil || n == 0 || strconv.FormatUint(n, 10) != string(raw) {
				return false
			}
		}
		index := 5
		if table == "privilege_history" {
			index = 8
		}
		zone := string(v[index])
		if !zones[zone] {
			if _, err := reviewzone.Load(zone); err != nil {
				return false
			}
			zones[zone] = true
		}
		days, err := strconv.Atoi(string(v[index+1]))
		if err != nil || strconv.Itoa(days) != string(v[index+1]) || (days != -1 && (days < 1 || days > 365)) {
			return false
		}
		flag := string(v[len(v)-1])
		if flag != "0" && flag != "1" {
			return false
		}
		due := v[len(v)-2]
		if due != nil && !validReviewTime(due) {
			return false
		}
		if table == "privilege_history" {
			return validDecision(v, string(due), flag == "1")
		}
	}
	return true
}

func validReviewTime(raw []byte) bool {
	const layout = "2006-01-02 15:04:05.000000"
	t, err := time.Parse(layout, string(raw))
	return err == nil && t.Year() >= 1000 && t.Format(layout) == string(raw)
}

// The archive stores UTC DATETIME(6) text. Canonical timestamps sort in
// chronological order. Avoid recalculating old dates using newer zone rules.
func validDecision(v [][]byte, due string, flagged bool) bool {
	changed, action, reason, prior := string(v[5]), string(v[6]), string(v[7]), string(v[10])
	if !validReviewTime(v[5]) || (v[10] != nil && !validReviewTime(v[10])) {
		return false
	}
	if string(v[4]) == "1" && (action != "start" || flagged) {
		return false
	}
	switch action {
	case "start":
		return prior == "" && due == changed && reason == "scheduled"
	case "cancel":
		return prior != "" && due == "" && reason == "cancelled"
	case "recheck":
		return flagged && prior > changed && due == changed && reason == "follow_up"
	case "confirm", "flag":
		if prior == "" || prior > changed || due <= changed {
			return false
		}
		if action == "confirm" {
			return !flagged && reason == "expected"
		}
		return flagged && (reason == "unknown_owner" || reason == "unexpected" || reason == "missing_evidence")
	}
	return false
}

// History may expire independently. Compare only versions that still exist.
// Foreign keys enforce the parent scope, including both directory aliases.
func reconcilePrivilegeReviews(ctx context.Context, tx *sql.Tx) error {
	var bad bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(
 SELECT 1 FROM privilege_history h
 JOIN privilege_reviews r USING (workspace_id,location_id,directory_id,identity_id)
 LEFT JOIN privilege_history p ON p.workspace_id=h.workspace_id AND p.location_id=h.location_id
   AND p.directory_id=h.directory_id AND p.identity_id=h.identity_id AND p.version=h.version-1
 WHERE h.version>r.version
    OR (h.version=r.version AND (h.zone<>r.zone OR h.review_days<>r.review_days
        OR h.flagged<>r.flagged OR NOT (h.due_at <=> r.due_at)))
    OR (p.version IS NOT NULL AND (
        NOT (h.previous_due_at <=> p.due_at)
        OR (h.action<>'start' AND (h.zone<>p.zone OR h.review_days<>p.review_days))
        OR (h.action IN ('start','cancel','recheck') AND h.flagged<>p.flagged)))
 )`).Scan(&bad)
	if err != nil {
		return err
	}
	if bad {
		return invalidArchive
	}
	return nil
}

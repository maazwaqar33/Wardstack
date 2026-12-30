package events

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"time"
)

// Confidence describes the evidence for a link, never a probability or severity.
type Match struct {
	Rule       string `json:"rule"`
	Confidence string `json:"confidence"`
	Incident   uint64 `json:"incident,string,omitempty"`
	Event      Record `json:"event"`
}

type Relationships struct {
	Version int     `json:"version"`
	Matches []Match `json:"matches"`
	Limited bool    `json:"limited"`
}

type lookup struct {
	kind, rule, confidence, predicate string
	values                            []any
	incident                          uint64
}

func nearby(r Record) []lookup {
	at, key := r.Recorded, r.Evidence.Key
	if r.Type == Delivery && r.Evidence.Incident != 0 {
		return []lookup{{Delivery, "same_incident", "high",
			"incident_id=? AND id<>? AND finished_at IS NOT NULL", []any{r.Evidence.Incident, key}, r.Evidence.Incident}}
	}
	if r.Source == nil || *r.Source == 0 {
		return nil
	}
	source := *r.Source
	switch r.Type {
	case GapOpened:
		return []lookup{
			{GapClosed, "same_gap", "high", "id=? AND source_id=? AND closed_at IS NOT NULL", []any{key, source}, 0},
			{GapOpened, "nearby_gaps", "low", "opened_at BETWEEN ? AND ? AND source_id<>? AND rule_version=?", []any{at.Add(-time.Minute), at.Add(time.Minute), source, r.Evidence.RuleVersion}, 0},
		}
	case GapClosed:
		lookups := []lookup{{GapOpened, "same_gap", "high", "id=? AND source_id=?", []any{key, source}, 0}}
		if r.Action == "reporting" {
			lookups = append(lookups, lookup{Heartbeat, "reporting_resumed", "medium",
				"source_id=? AND received_at BETWEEN ? AND ? AND observed_at>? AND observed_at<=received_at",
				[]any{source, at.Add(-10 * time.Second), at, at.Add(-120 * time.Second)}, 0})
		}
		return lookups
	case Heartbeat:
		if r.Observed != nil && !r.Observed.After(at) && r.Observed.After(at.Add(-120*time.Second)) {
			return []lookup{{GapClosed, "reporting_resumed", "medium",
				"source_id=? AND resolution='reporting' AND closed_at BETWEEN ? AND ? AND closed_at<?",
				[]any{source, at, at.Add(10 * time.Second), r.Observed.Add(120 * time.Second)}, 0}}
		}
	case Snapshot:
		return []lookup{{Audit, "account_capture", "medium",
			"source_id=? AND operation='accounts.capture' AND occurred_at BETWEEN ? AND ?", []any{source, at, at.Add(30 * time.Second)}, 0}}
	case Audit:
		if r.Action == "accounts.capture" {
			return []lookup{{Snapshot, "account_capture", "medium", "source_id=? AND captured_at BETWEEN ? AND ?", []any{source, at.Add(-30 * time.Second), at}, 0}}
		}
	}
	return nil
}

// Match the version-one detector's UTC buckets and its retained evidence bounds.
// A delivery can refer to a case whose evidence grew after the attempt finished.
func incidentLookup(ctx context.Context, tx *sql.Tx, r Record) (*lookup, error) {
	var rule string
	var source, id uint64
	var bucket, first, last time.Time
	if r.Type == Delivery {
		id = r.Evidence.Incident
		err := tx.QueryRowContext(ctx, `SELECT rule_code,source_id,bucket_at,first_at,last_at FROM incidents
 WHERE workspace_id=? AND location_id=? AND id=? AND rule_version=1`, r.Workspace, r.Location, id).Scan(&rule, &source, &bucket, &first, &last)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		switch rule {
		case "signal_gap":
			return &lookup{GapOpened, "gap_case", "high", "source_id=? AND opened_at=? AND rule_version=1", []any{source, bucket}, id}, nil
		case "queue_backlog":
			return &lookup{Heartbeat, "backlog_case", "medium",
				"source_id=? AND received_at BETWEEN ? AND ? AND pending>=60 AND observed_at>received_at-INTERVAL 120 SECOND",
				[]any{source, first, last}, id}, nil
		case "access_denials":
			return &lookup{Audit, "denial_case", "medium",
				"occurred_at BETWEEN ? AND ? AND operation IN ('access.denied','enrollment.denied')", []any{first, last}, id}, nil
		}
		return nil, nil
	}
	match, confidence := "", "medium"
	switch {
	case r.Type == GapOpened && r.Source != nil && r.Evidence.RuleVersion == 1:
		rule, source, bucket, match, confidence = "signal_gap", *r.Source, r.Recorded, "gap_case", "high"
	case r.Type == Heartbeat && r.Source != nil && r.Evidence.Pending != nil && *r.Evidence.Pending >= 60 && r.Observed != nil && r.Observed.After(r.Recorded.Add(-120*time.Second)):
		rule, source, bucket, match = "queue_backlog", *r.Source, r.Recorded.UTC().Truncate(time.Hour), "backlog_case"
	case r.Type == Audit && (r.Action == "access.denied" || r.Action == "enrollment.denied"):
		rule, bucket, match = "access_denials", r.Recorded.UTC().Truncate(5*time.Minute), "denial_case"
	default:
		return nil, nil
	}
	err := tx.QueryRowContext(ctx, `SELECT id FROM incidents
 WHERE workspace_id=? AND location_id=? AND rule_code=? AND rule_version=1 AND source_id=? AND bucket_at=?
 AND first_at<=? AND last_at>=?`, r.Workspace, r.Location, rule, source, bucket, r.Recorded, r.Recorded).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &lookup{Delivery, match, confidence, "incident_id=? AND finished_at IS NOT NULL", []any{id}, id}, nil
}

// Correlate runs only on demand, in the same read snapshot as the anchor.
// Each rule reads one extra record so the UI can disclose truncation.
func Correlate(ctx context.Context, tx *sql.Tx, anchor Record, high uint64) (*Relationships, error) {
	const perRule = 4
	rules := nearby(anchor)
	incident, err := incidentLookup(ctx, tx, anchor)
	if err != nil {
		return nil, err
	}
	if incident != nil {
		rules = append(rules, *incident)
	}
	result := &Relationships{Version: 1, Matches: []Match{}}
	seen := map[string]bool{anchor.ID: true}
	for _, rule := range rules {
		for _, p := range projections {
			if p.kind != rule.kind {
				continue
			}
			rows, err := p.selectRecords(ctx, tx, anchor.Workspace, anchor.Location, high, perRule+1, rule.predicate, rule.values...)
			if err != nil {
				return nil, err
			}
			if len(rows) > perRule {
				result.Limited = true
				rows = rows[:perRule]
			}
			for _, r := range rows {
				if seen[r.ID] {
					continue
				}
				seen[r.ID] = true
				result.Matches = append(result.Matches, Match{rule.rule, rule.confidence, rule.incident, r})
			}
		}
	}
	rank := map[string]int{"high": 0, "medium": 1, "low": 2}
	slices.SortFunc(result.Matches, func(a, b Match) int {
		if d := rank[a.Confidence] - rank[b.Confidence]; d != 0 {
			return d
		}
		return compare(a.Event, b.Event)
	})
	return result, nil
}

package access

import (
	"context"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/events"
)

const maxReportingGaps = 10

type reportingGap struct {
	OpeningID  string     `json:"opening_event_id"`
	ClosureID  string     `json:"closure_event_id,omitempty"`
	LastSeen   time.Time  `json:"last_seen"`
	Opened     time.Time  `json:"opened_at"`
	Closed     *time.Time `json:"closed_at,omitempty"`
	Resolution *string    `json:"resolution,omitempty"`
}

type reportingHistory struct {
	Gaps    []reportingGap `json:"gaps"`
	Limited bool           `json:"limited"`
}

func (s *Server) sourceReporting(ctx context.Context, source uint64) (*reportingHistory, error) {
	// Read both ranges in one snapshot so a concurrent recovery cannot
	// duplicate or hide the open gap. The source/closed_at index supports
	// both lookups. Sort only the bounded candidates, with the open gap first.
	rows, err := s.db.QueryContext(ctx, `
 SELECT id, last_seen, opened_at, closed_at, resolution FROM (
   (SELECT id, last_seen, opened_at, closed_at, resolution FROM signal_gaps
    WHERE workspace_id=? AND location_id=? AND source_id=? AND closed_at IS NULL
    LIMIT 1)
   UNION ALL
   (SELECT id, last_seen, opened_at, closed_at, resolution FROM signal_gaps
    WHERE workspace_id=? AND location_id=? AND source_id=?
      AND closed_at BETWEEN UTC_TIMESTAMP(6)-INTERVAL 1 DAY AND UTC_TIMESTAMP(6)
    ORDER BY closed_at DESC, id DESC LIMIT ?)
 ) AS recent_gaps
 ORDER BY closed_at IS NULL DESC, closed_at DESC, id DESC`,
		s.workspace, s.location, source, s.workspace, s.location, source, maxReportingGaps+1)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	history := &reportingHistory{Gaps: []reportingGap{}}
	for rows.Next() {
		if len(history.Gaps) == maxReportingGaps {
			history.Limited = true
			break
		}
		var gap reportingGap
		var id uint64
		if err := rows.Scan(&id, &gap.LastSeen, &gap.Opened, &gap.Closed, &gap.Resolution); err != nil {
			return nil, err
		}
		gap.OpeningID = events.Reference(s.workspace, s.location, events.GapOpened, id)
		if gap.Closed != nil {
			gap.ClosureID = events.Reference(s.workspace, s.location, events.GapClosed, id)
		}
		history.Gaps = append(history.Gaps, gap)
	}
	return history, rows.Err()
}

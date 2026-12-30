package access

import (
	"context"
	"database/sql"
	"net/http"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

// Owners can preview the next batch. Only the offline retention role can
// change periods, release a hold or delete records.
func (s *Server) retentionPreview(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	if _, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie))); err != nil {
		reply(w, nil, err)
		return
	}
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer tx.Rollback()
	policy, err := store.ReadRetention(ctx, tx, s.workspace, s.location, false)
	if err != nil {
		reply(w, nil, err)
		return
	}
	var now time.Time
	if err = tx.QueryRowContext(ctx, "SELECT UTC_TIMESTAMP(6)").Scan(&now); err != nil {
		reply(w, nil, err)
		return
	}
	report := store.NewRetentionReport(policy, now)
	if err = report.Preview(ctx, tx, s.workspace, s.location); err != nil {
		reply(w, nil, err)
		return
	}
	if err = tx.Commit(); err != nil {
		reply(w, nil, err)
		return
	}
	// Keep the retention snapshot available if the optional source summary
	// times out. A null summary is distinct from an empty location.
	agentCtx, stop := context.WithTimeout(ctx, 2*time.Second)
	defer stop()
	agents, err := s.agentPressure(agentCtx, now)
	if err != nil {
		agents = nil
	}
	result := struct {
		store.RetentionReport
		Database volumeStatus   `json:"database"`
		Archive  volumeStatus   `json:"archive"`
		Agents   *agentPressure `json:"agents"`
	}{report, s.volumeStatus("database", now), s.volumeStatus("archive", now), agents}
	reply(w, result, nil)
}

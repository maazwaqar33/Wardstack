package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/go-sql-driver/mysql"
	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
)

type Recorder struct{ DB *sql.DB }

// Record serializes ingestion and revocation on the same source row.
// An exact duplicate is acknowledged without updating the liveness clock.
func (s Recorder) Record(ctx context.Context, cert [32]byte, event heartbeat.Event) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var workspace, location, source uint64
	err = tx.QueryRowContext(ctx, `SELECT workspace_id,location_id,source_id FROM sources
 WHERE cert_sha256=? AND revoked_at IS NULL FOR UPDATE`, cert[:]).Scan(&workspace, &location, &source)
	if errors.Is(err, sql.ErrNoRows) {
		return heartbeat.ErrDenied
	}
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO heartbeats
 (workspace_id,location_id,source_id,event_id,observed_at,received_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP(6))`,
		workspace, location, source, event.ID[:], event.Observed)
	var duplicate *mysql.MySQLError
	if errors.As(err, &duplicate) && duplicate.Number == 1062 {
		var observed time.Time
		err = tx.QueryRowContext(ctx, `SELECT observed_at FROM heartbeats
   WHERE workspace_id=? AND location_id=? AND source_id=? AND event_id=?`,
			workspace, location, source, event.ID[:]).Scan(&observed)
		if err != nil {
			return err
		}
		if !observed.Equal(event.Observed) {
			return heartbeat.ErrConflict
		}
		return nil
	}
	if err != nil {
		return err
	}
	// Old deliveries cannot advance the source beyond their observation time.
	_, err = tx.ExecContext(ctx, `UPDATE sources SET last_seen=LEAST(UTC_TIMESTAMP(6),?)
 WHERE cert_sha256=? AND (last_seen IS NULL OR last_seen<LEAST(UTC_TIMESTAMP(6),?))`, event.Observed, cert[:], event.Observed)
	if err != nil {
		return err
	}
	return tx.Commit()
}

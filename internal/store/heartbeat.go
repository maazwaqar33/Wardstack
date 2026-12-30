package store

import (
	"context"
	"database/sql"
	"errors"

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
	var allowed uint8
	err = tx.QueryRowContext(ctx, `SELECT workspace_id,location_id,source_id,collection_mask FROM sources
 WHERE cert_sha256=? AND revoked_at IS NULL FOR UPDATE`, cert[:]).Scan(&workspace, &location, &source, &allowed)
	if errors.Is(err, sql.ErrNoRows) {
		return heartbeat.ErrDenied
	}
	if err != nil {
		return err
	}
	if !event.Sample.Permitted(allowed) {
		return heartbeat.ErrReadings
	}
	// A location-local lock gives readers a commit-ordered high water mark.
	// Rollback also undoes this increment on duplicate or failure.
	_, err = tx.ExecContext(ctx, `INSERT INTO signal_clock(workspace_id,location_id,revision)
 VALUES(?,?,1) ON DUPLICATE KEY UPDATE revision=revision+1`, workspace, location)
	if err != nil {
		return err
	}
	var capacity heartbeat.Capacity
	var arch, cpus, queued, rejected, refused any
	if p := event.Sample; p != nil {
		capacity = p.Capacity
		if p.Arch != "" {
			arch, cpus = p.Arch, p.CPUs
		}
		queued, rejected, refused = p.Queued, p.Rejected, p.Refused
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO heartbeats
 (workspace_id,location_id,source_id,event_id,observed_at,received_at,revision,linux_arch,logical_cpus,pending,quarantined,refused,memory_total_mib,memory_available_mib,spool_total_mib,spool_available_mib)
 SELECT workspace_id,location_id,?,?,?,UTC_TIMESTAMP(6),revision,?,?,?,?,?,?,?,?,?
 FROM signal_clock WHERE workspace_id=? AND location_id=?`,
		source, event.ID[:], event.Observed, arch, cpus, queued, rejected, refused,
		capacity.MemoryTotal, capacity.MemoryAvailable, capacity.SpoolTotal, capacity.SpoolAvailable, workspace, location)
	var duplicate *mysql.MySQLError
	if errors.As(err, &duplicate) && duplicate.Number == 1062 {
		var same bool
		err = tx.QueryRowContext(ctx, `SELECT observed_at=? AND linux_arch <=> ? AND logical_cpus <=> ?
    AND pending <=> ? AND quarantined <=> ? AND refused <=> ?
    AND memory_total_mib <=> ? AND memory_available_mib <=> ? AND spool_total_mib <=> ? AND spool_available_mib <=> ? FROM heartbeats
    WHERE workspace_id=? AND location_id=? AND source_id=? AND event_id=?`,
			event.Observed, arch, cpus, queued, rejected, refused,
			capacity.MemoryTotal, capacity.MemoryAvailable, capacity.SpoolTotal, capacity.SpoolAvailable, workspace, location, source, event.ID[:]).Scan(&same)
		if err != nil {
			return err
		}
		if !same {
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
	_, err = tx.ExecContext(ctx, `UPDATE signal_gaps SET closed_at=UTC_TIMESTAMP(6),resolution='reporting'
 WHERE workspace_id=? AND location_id=? AND source_id=? AND active=1 AND cert_sha256=?
 AND ?>UTC_TIMESTAMP(6)-INTERVAL 120 SECOND`, workspace, location, source, cert[:], event.Observed)
	if err != nil {
		return err
	}
	return tx.Commit()
}

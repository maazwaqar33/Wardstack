package access

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

const inventoryHistoryLimit = 20

// The browser echoes what the owner saw. Only server-computed values are saved.
type inventoryResults struct {
	CPUVersion    int    `json:"cpu_version"`
	MemoryVersion int    `json:"memory_version"`
	SpoolVersion  int    `json:"spool_version"`
	Threshold     int    `json:"threshold_percent"`
	CPU           string `json:"cpu_result"`
	Memory        string `json:"memory_result"`
	Spool         string `json:"spool_result"`
}

type inventoryDecision struct {
	inventoryResults
	Operator  string    `json:"operator,omitempty"`
	Revision  uint64    `json:"revision,string"`
	Reference uint64    `json:"reference_revision,omitempty,string"`
	Observed  time.Time `json:"observed_at"`
	Decided   time.Time `json:"decided_at"`
	Expires   time.Time `json:"expires_at"`
	Decision  string    `json:"decision"`
}

func (s *Server) inventoryDecisions(ctx context.Context, source uint64) ([]inventoryDecision, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT revision,COALESCE(reference_revision,0),observed_at,decided_at,expires_at,decision,
 cpu_version,memory_version,spool_version,threshold_percent,cpu_result,memory_result,spool_result,COALESCE(operator_name,'')
 FROM inventory_decisions WHERE workspace_id=? AND location_id=? AND source_id=? AND expires_at>=UTC_TIMESTAMP(6)
 ORDER BY decided_at DESC,revision DESC LIMIT ?`, s.workspace, s.location, source, inventoryHistoryLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []inventoryDecision{}
	for rows.Next() {
		var d inventoryDecision
		if err := rows.Scan(&d.Revision, &d.Reference, &d.Observed, &d.Decided, &d.Expires, &d.Decision,
			&d.CPUVersion, &d.MemoryVersion, &d.SpoolVersion, &d.Threshold, &d.CPU, &d.Memory, &d.Spool, &d.Operator); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func capacityResult(status string) string {
	switch status {
	case "ok":
		return "Pass"
	case "low":
		return "Fail"
	default:
		return "Unknown"
	}
}

// A visible tab may retain a CPU baseline across refreshes. Resolve the exact
// reference from this source's bounded window, never from a submitted CPU value.
func inventorySnapshot(samples []observation, source, revision, reference uint64, now time.Time) (inventoryDecision, error) {
	var d inventoryDecision
	h := inventoryVersions(samples, source)
	if h.Partial || len(h.Versions) == 0 {
		return d, conflict
	}
	latest := h.Versions[0]
	age := now.Sub(latest.Last)
	if latest.LatestRevision != revision || age < -5*time.Second || age >= 2*time.Minute {
		return d, conflict
	}
	h.assess(now, false)
	d = inventoryDecision{
		Revision: revision, Observed: latest.Last, Decided: now,
		inventoryResults: inventoryResults{
			CPUVersion: 1, MemoryVersion: 1, SpoolVersion: 1, Threshold: h.Assessment.Threshold,
			CPU: "Unknown", Memory: capacityResult(h.Assessment.Memory), Spool: capacityResult(h.Assessment.Spool),
		},
	}
	if latest.Arch != "" && reference != 0 {
		for _, sample := range samples[1:] {
			if sample.Revision != reference || sample.Arch == nil || sample.CPUs == nil || *sample.Arch == "" || *sample.CPUs == 0 {
				continue
			}
			d.Reference = reference
			d.CPU = "Fail"
			if *sample.Arch == latest.Arch && *sample.CPUs == latest.CPUs {
				d.CPU = "Pass"
			}
			break
		}
		if d.Reference == 0 {
			return d, conflict
		}
	} else if reference != 0 {
		return d, conflict
	} else if latest.Arch != "" {
		if len(samples) == 1 {
			d.CPU = "Not applicable"
		} else if len(h.Versions) == 1 || h.Versions[1].Arch != "" {
			return d, conflict
		}
	}
	return d, nil
}

func (s *Server) recordInventoryDecision(r *http.Request) (any, error) {
	var input struct {
		inventoryResults
		Source    uint64 `json:"source,string"`
		Revision  uint64 `json:"revision,string"`
		Reference uint64 `json:"reference_revision,string"`
		Decision  string `json:"decision"`
	}
	if decode(r, &input) != nil || input.Source == 0 || input.Revision == 0 || (input.Decision != "reviewed" && input.Decision != "follow_up") {
		return nil, badCase
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var active int
	var actor string
	err = tx.QueryRowContext(ctx, `SELECT 1 FROM installation_owner WHERE singleton=1
 AND session_digest=? AND session_expiry>UTC_TIMESTAMP(6) FOR SHARE`, s.sessionDigest(cookie(r, sessionCookie))).Scan(&active)
	if errors.Is(err, sql.ErrNoRows) {
		v, e := s.operatorSession(ctx, tx, cookie(r, sessionCookie), true)
		if e != nil {
			return nil, e
		}
		if v.Role != "reviewer" {
			return nil, denied
		}
		actor = v.Name
		err = nil
	}
	if err != nil {
		return nil, err
	}

	// Ingestion and revocation take this same lock. Serialize decisions before
	// opening the consistent read view so a competing save sees the first one.
	if err = tx.QueryRowContext(ctx, `SELECT 1 FROM sources WHERE workspace_id=? AND location_id=? AND source_id=?
 AND revoked_at IS NULL FOR UPDATE`, s.workspace, s.location, input.Source).Scan(&active); err != nil {
		return nil, err
	}
	var high uint64
	var existing bool
	err = tx.QueryRowContext(ctx, `SELECT revision, EXISTS(SELECT 1 FROM inventory_decisions
 WHERE workspace_id=? AND location_id=? AND source_id=? AND revision=?)
 FROM signal_clock WHERE workspace_id=? AND location_id=?`,
		s.workspace, s.location, input.Source, input.Revision, s.workspace, s.location).Scan(&high, &existing)
	if err != nil {
		return nil, err
	}
	if existing {
		return nil, conflict
	}
	samples, err := s.inventorySamples(ctx, tx, input.Source, high, false)
	if err != nil {
		return nil, err
	}
	policy, err := store.ReadRetention(ctx, tx, s.workspace, s.location, true)
	if err != nil {
		return nil, err
	}
	var now time.Time
	if err = tx.QueryRowContext(ctx, "SELECT UTC_TIMESTAMP(6)").Scan(&now); err != nil {
		return nil, err
	}
	d, err := inventorySnapshot(samples, input.Source, input.Revision, input.Reference, now)
	if err != nil {
		return nil, err
	}
	if d.inventoryResults != input.inventoryResults {
		return nil, conflict
	}
	d.Expires = now.AddDate(0, 0, policy.Days["inventory_decisions"])
	d.Decision = input.Decision
	d.Operator = actor
	_, err = tx.ExecContext(ctx, `INSERT INTO inventory_decisions
 (workspace_id,location_id,source_id,revision,reference_revision,observed_at,decided_at,expires_at,decision,
 cpu_version,memory_version,spool_version,threshold_percent,cpu_result,memory_result,spool_result,operator_name)
 VALUES(?,?,?,?,NULLIF(?,0),?,?,?,?,?,?,?,?,?,?,?,NULLIF(?,''))`,
		s.workspace, s.location, input.Source, d.Revision, d.Reference, d.Observed, d.Decided, d.Expires, d.Decision,
		d.CPUVersion, d.MemoryVersion, d.SpoolVersion, d.Threshold, d.CPU, d.Memory, d.Spool, d.Operator)
	if err != nil {
		return nil, err
	}
	if actor != "" {
		err = s.operatorAudit(ctx, tx, "inventory."+d.Decision, actor, input.Source)
	} else {
		err = s.audit(ctx, tx, "inventory."+d.Decision, input.Source)
	}
	if err != nil {
		return nil, err
	}
	return d, tx.Commit()
}

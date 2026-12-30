package access

import (
	"context"
	"errors"
	"io"
	"os"
	"strconv"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
	"github.com/maazwaqar33/Wardstack/internal/store"
)

type volumeStatus struct {
	Status    string     `json:"status"`
	Observed  *time.Time `json:"observed_at,omitempty"`
	Total     *uint64    `json:"total_mib,omitempty"`
	Available *uint64    `json:"available_mib,omitempty"`
}

func diskPressure(total, available *uint64) string {
	if total == nil || available == nil || !(heartbeat.Capacity{SpoolTotal: total, SpoolAvailable: available}).Valid() {
		return "unknown"
	}
	switch {
	case *available*100 < *total*5:
		return "critical"
	case *available*100 < *total*10:
		return "warning"
	default:
		return "ok"
	}
}

// Open only the two fixed filenames under a dedicated private root.
// Do not return paths, unreadable bytes or readings for a different scope.
func (s *Server) volumeStatus(kind string, now time.Time) volumeStatus {
	root := s.storageFiles
	unknown := volumeStatus{Status: "unknown"}
	if root == nil {
		return volumeStatus{Status: "disabled"}
	}
	info, err := root.Stat(".")
	if err != nil || info.Mode().Perm() != 0700 {
		return unknown
	}
	name := kind + ".wss"
	st, err := root.Lstat(name)
	if errors.Is(err, os.ErrNotExist) {
		return volumeStatus{Status: "missing"}
	}
	if err != nil || !st.Mode().IsRegular() || st.Mode().Perm() != 0600 || st.Size() > 192 {
		return unknown
	}
	f, err := root.OpenFile(name, accountReadFlags, 0)
	if err != nil {
		return unknown
	}
	defer f.Close()
	actual, err := f.Stat()
	if err != nil || !os.SameFile(st, actual) || actual.Mode().Perm() != 0600 || !actual.Mode().IsRegular() {
		return unknown
	}
	raw, err := io.ReadAll(io.LimitReader(f, 193))
	if err != nil || len(raw) > 192 || int64(len(raw)) != actual.Size() {
		return unknown
	}
	v, ok := store.ParseVolume(string(raw), s.workspace, s.location, kind, now)
	if !ok {
		return unknown
	}
	at := time.Unix(v.Observed, 0).UTC()
	if now.Sub(at) >= 5*time.Minute {
		return volumeStatus{Status: "stale", Observed: &at}
	}
	status := diskPressure(&v.Total, &v.Available)
	// A maximum-size archive needs 512 MiB plus room for filesystem overhead.
	if kind == "archive" && v.Available <= 512 && status == "ok" {
		status = "warning"
	}
	return volumeStatus{status, &at, &v.Total, &v.Available}
}

type sourceReading struct {
	Source    string     `json:"source"`
	Observed  *time.Time `json:"observed_at,omitempty"`
	Pending   *uint32    `json:"pending,omitempty"`
	Available *uint64    `json:"available_mib,omitempty"`
	Total     *uint64    `json:"total_mib,omitempty"`
}

type pressureGroup struct {
	Count    int             `json:"count"`
	Examples []sourceReading `json:"examples,omitempty"`
}

type pressureGroups map[string]*pressureGroup

func (g pressureGroups) add(status string, v sourceReading) {
	group := g[status]
	if group == nil {
		group = &pressureGroup{}
		g[status] = group
	}
	group.Count++
	if status != "ok" && status != "disabled" && len(group.Examples) < 3 {
		group.Examples = append(group.Examples, v)
	}
}

type agentPressure struct {
	Sources int            `json:"sources"`
	Limited bool           `json:"limited"`
	Queues  pressureGroups `json:"queues"`
	Disks   pressureGroups `json:"disks"`
}

func queuePressure(pending *uint32) string {
	switch {
	case pending == nil:
		return "unknown"
	case *pending >= 8064:
		return "critical"
	case *pending >= 60:
		return "warning"
	default:
		return "ok"
	}
}

// Resolve the last observation, not simply the latest receipt, so replaying
// an older sample cannot change a current reading. Rotation clears last_seen.
// One statement uses the source_window index for recent matching receipts.
func (s *Server) agentPressure(ctx context.Context, now time.Time) (*agentPressure, error) {
	result := agentPressure{Queues: pressureGroups{}, Disks: pressureGroups{}}
	const limit = 10000
	rows, err := s.db.QueryContext(ctx, `SELECT s.source_id,s.last_seen,s.collection_mask,h.pending,
 IF(s.collection_mask & ?,h.spool_total_mib,NULL),IF(s.collection_mask & ?,h.spool_available_mib,NULL)
 FROM (
 SELECT workspace_id,location_id,source_id,last_seen,collection_mask FROM sources
 WHERE workspace_id=? AND location_id=? AND revoked_at IS NULL
 ORDER BY source_id LIMIT ?
 ) s LEFT JOIN LATERAL (
 SELECT pending,spool_total_mib,spool_available_mib FROM heartbeats b
 WHERE b.workspace_id=s.workspace_id AND b.location_id=s.location_id AND b.source_id=s.source_id
 AND s.last_seen>? AND b.observed_at=s.last_seen AND b.received_at>=s.last_seen
 AND b.received_at<=? AND b.revision IS NOT NULL
 ORDER BY b.received_at DESC,b.revision DESC LIMIT 1
 ) h ON TRUE ORDER BY s.source_id`, heartbeat.AllowSpool, heartbeat.AllowSpool, s.workspace, s.location, limit+1, now.Add(-2*time.Minute), now)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		if result.Sources == limit {
			result.Limited = true
			break
		}
		var id uint64
		var mask uint8
		var at *time.Time
		var pending *uint32
		var total, available *uint64
		if err = rows.Scan(&id, &at, &mask, &pending, &total, &available); err != nil {
			return nil, err
		}
		result.Sources++
		queue, disk := "unknown", "unknown"
		reading := sourceReading{Source: strconv.FormatUint(id, 10)}
		volume := reading
		if at != nil && !at.After(now) {
			reading.Observed, volume.Observed = at, at
			if now.Sub(*at) >= 2*time.Minute {
				queue, disk = "stale", "stale"
			} else {
				queue = queuePressure(pending)
				reading.Pending = pending
				disk = diskPressure(total, available)
				if disk != "unknown" {
					volume.Total, volume.Available = total, available
				}
			}
		}
		if mask&heartbeat.AllowSpool == 0 {
			disk = "disabled"
		}
		result.Queues.add(queue, reading)
		result.Disks.add(disk, volume)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return &result, nil
}

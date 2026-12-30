package access

import (
	"context"
	"database/sql"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
)

const maxInventorySamples = 2048
const maxInventoryVersions = 50
const maxPriorReadings = 10

// A version groups consecutive observations of the same inventory. The
// revision identifies the first supporting event within the read window.
type inventoryVersion struct {
	heartbeat.Capacity
	LatestRevision uint64    `json:"latest_revision,string"`
	Revision       uint64    `json:"revision,string"`
	First          time.Time `json:"first_observed"`
	Last           time.Time `json:"last_observed"`
	Samples        int       `json:"samples"`
	Arch           string    `json:"linux_arch,omitempty"`
	CPUs           uint16    `json:"logical_cpus,omitempty"`
}

type capacityAssessment struct {
	At        time.Time `json:"assessed_at"`
	Threshold int       `json:"threshold_percent"`
	Memory    string    `json:"memory"`
	Spool     string    `json:"spool"`
}

type capacityReading struct {
	heartbeat.Capacity
	Revision uint64    `json:"revision,string"`
	Observed time.Time `json:"observed_at"`
}

type inventoryHistory struct {
	Readings   *uint8              `json:"readings,omitempty"`
	Decisions  []inventoryDecision `json:"decisions"`
	Prior      []capacityReading   `json:"prior_capacity"`
	Assessment capacityAssessment  `json:"assessment"`
	Source     uint64              `json:"source,string"`
	Versions   []inventoryVersion  `json:"versions"`
	Partial    bool                `json:"partial"`
}

func sameTotal(a, b *uint64) bool {
	return a == nil && b == nil || a != nil && b != nil && *a == *b
}

// Availability belongs to the most recent sample in a version. Routine
// fluctuations must not crowd out changes in provisioned capacity.
func inventoryVersions(samples []observation, source uint64) inventoryHistory {
	history := inventoryHistory{Source: source, Versions: []inventoryVersion{}, Prior: []capacityReading{}}
	if len(samples) > maxInventorySamples {
		history.Partial = true
		samples = samples[:maxInventorySamples]
	}
	// A buffered heartbeat can arrive after a more recent observation.
	sort.Slice(samples, func(i, j int) bool {
		if samples[i].Observed.Equal(samples[j].Observed) {
			return samples[i].Revision > samples[j].Revision
		}
		return samples[i].Observed.After(samples[j].Observed)
	})
	// Keep individual readings independent of configuration versions. A
	// truncated receipt window cannot establish the latest observation.
	if !history.Partial && len(samples) > 1 {
		for _, event := range samples[1:min(len(samples), maxPriorReadings+1)] {
			history.Prior = append(history.Prior, capacityReading{
				Capacity: event.Capacity, Revision: event.Revision, Observed: event.Observed,
			})
		}
	}
	for _, event := range samples {
		var arch string
		var cpus uint16
		if event.Arch != nil && event.CPUs != nil && *event.Arch != "" && *event.CPUs > 0 {
			arch, cpus = *event.Arch, *event.CPUs
		}
		n := len(history.Versions)
		if n > 0 {
			v := &history.Versions[n-1]
			if v.Arch == arch && v.CPUs == cpus && sameTotal(v.MemoryTotal, event.MemoryTotal) && sameTotal(v.SpoolTotal, event.SpoolTotal) {
				v.First, v.Revision = event.Observed, event.Revision
				v.Samples++
				continue
			}
		}
		if n == maxInventoryVersions {
			history.Partial = true
			break
		}
		history.Versions = append(history.Versions, inventoryVersion{
			Capacity: event.Capacity, LatestRevision: event.Revision,
			Revision: event.Revision, First: event.Observed, Last: event.Observed,
			Samples: 1, Arch: arch, CPUs: cpus,
		})
	}
	return history
}

func (h *inventoryHistory) assess(now time.Time, truncated bool) {
	const threshold = 10
	result := capacityAssessment{At: now, Threshold: threshold, Memory: "unknown", Spool: "unknown"}
	if len(h.Versions) > 0 {
		latest := h.Versions[0]
		age := now.Sub(latest.Last)
		check := func(total, available *uint64) string {
			if total == nil || available == nil || *total == 0 || *available > *total || age < -5*time.Second {
				return "unknown"
			}
			if truncated {
				return "incomplete"
			}
			if age >= 2*time.Minute {
				return "stale"
			}
			if *available*100 < *total*threshold {
				return "low"
			}
			return "ok"
		}
		result.Memory = check(latest.MemoryTotal, latest.MemoryAvailable)
		result.Spool = check(latest.SpoolTotal, latest.SpoolAvailable)
	}
	h.Assessment = result
}

func (s *Server) inventory(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	high, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie)))
	if err == denied {
		if _, err = s.operatorSession(ctx, s.db, cookie(r, sessionCookie), false); err == nil {
			err = s.db.QueryRowContext(ctx, `SELECT COALESCE((SELECT revision FROM signal_clock WHERE workspace_id=? AND location_id=?),0)`,
				s.workspace, s.location).Scan(&high)
		}
	}
	if err != nil {
		reply(w, nil, err)
		return
	}
	params, err := url.ParseQuery(r.URL.RawQuery)
	source, parseErr := strconv.ParseUint(params.Get("source"), 10, 64)
	if err != nil || len(params) != 1 || len(params["source"]) != 1 || parseErr != nil || source == 0 {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	samples, err := s.inventorySamples(ctx, s.db, source, high)
	if err != nil {
		reply(w, nil, err)
		return
	}
	history := inventoryVersions(samples, source)
	history.assess(time.Now().UTC(), len(samples) > maxInventorySamples)
	err = s.db.QueryRowContext(ctx, `SELECT (SELECT collection_mask FROM sources WHERE workspace_id=? AND location_id=? AND source_id=? AND revoked_at IS NULL)`,
		s.workspace, s.location, source).Scan(&history.Readings)
	if err != nil {
		reply(w, nil, err)
		return
	}
	history.Decisions, err = s.inventoryDecisions(ctx, source)
	reply(w, history, err)
}

type inventoryReader interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func (s *Server) inventorySamples(ctx context.Context, db inventoryReader, source, high uint64) ([]observation, error) {
	// Match the source_window index and bound the work before reordering.
	rows, err := db.QueryContext(ctx, `SELECT revision,observed_at,linux_arch,logical_cpus,memory_total_mib,memory_available_mib,spool_total_mib,spool_available_mib
 FROM heartbeats WHERE workspace_id=? AND location_id=? AND source_id=?
 AND received_at>=UTC_TIMESTAMP(6)-INTERVAL 1 DAY AND received_at<=UTC_TIMESTAMP(6)
 AND revision<=? ORDER BY received_at DESC,revision DESC LIMIT ?`,
		s.workspace, s.location, source, high, maxInventorySamples+1)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var samples []observation
	for rows.Next() {
		var sample observation
		if err := rows.Scan(&sample.Revision, &sample.Observed, &sample.Arch, &sample.CPUs, &sample.MemoryTotal, &sample.MemoryAvailable, &sample.SpoolTotal, &sample.SpoolAvailable); err != nil {
			return nil, err
		}
		samples = append(samples, sample)
	}
	return samples, rows.Err()
}

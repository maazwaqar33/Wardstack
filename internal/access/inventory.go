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
	Reporting  *reportingHistory   `json:"reporting,omitempty"`
	Collector  *collectorWindow    `json:"collector,omitempty"`
	Coverage   *readingCoverage    `json:"coverage,omitempty"`
	Readings   *uint8              `json:"readings,omitempty"`
	Decisions  []inventoryDecision `json:"decisions"`
	Prior      []capacityReading   `json:"prior_capacity"`
	Assessment capacityAssessment  `json:"assessment"`
	Source     uint64              `json:"source,string"`
	Versions   []inventoryVersion  `json:"versions"`
	Partial    bool                `json:"partial"`
}

// Coverage describes one observation, independently of the source's current
// collection mask. The latter can change after a heartbeat was accepted.
type readingCoverage struct {
	Revision  uint64 `json:"revision,string"`
	Freshness string `json:"freshness"`
	CPU       string `json:"cpu"`
	Memory    string `json:"memory"`
	Spool     string `json:"spool"`
}

func readingFreshness(age time.Duration, limited bool) string {
	switch {
	case age < -5*time.Second:
		return "clock"
	case limited:
		return "limited"
	case age >= 2*time.Minute:
		return "stale"
	default:
		return "recent"
	}
}

func capacityCoverage(total, available *uint64) string {
	switch {
	case total == nil && available == nil:
		return "missing"
	case total == nil || available == nil:
		return "partial"
	case *total == 0 || *available > *total:
		return "invalid"
	default:
		return "present"
	}
}

func coverageFor(sample observation, now time.Time, limited bool) *readingCoverage {
	// Inventory versions intentionally drop incomplete CPU pairs. Inspect
	// the original fields so a partial reading stays distinct from absence.
	cpu := "present"
	switch {
	case sample.Arch == nil && sample.CPUs == nil:
		cpu = "missing"
	case sample.Arch == nil || sample.CPUs == nil:
		cpu = "partial"
	case *sample.Arch == "" || *sample.CPUs == 0:
		cpu = "invalid"
	}
	return &readingCoverage{
		Revision: sample.Revision, Freshness: readingFreshness(now.Sub(sample.Observed), limited),
		CPU: cpu, Memory: capacityCoverage(sample.MemoryTotal, sample.MemoryAvailable),
		Spool: capacityCoverage(sample.SpoolTotal, sample.SpoolAvailable),
	}
}

// Refusals and quarantines are cumulative unsigned 64-bit counters. A nil
// reading is different from a reported zero, including on older heartbeats.
type collectorSample struct {
	Revision    uint64    `json:"revision,string"`
	Observed    time.Time `json:"observed_at"`
	Received    time.Time `json:"received_at"`
	Pending     *uint32   `json:"pending,omitempty"`
	Refused     *uint64   `json:"refused,string,omitempty"`
	Quarantined *uint64   `json:"quarantined,string,omitempty"`
}

type collectorWindow struct {
	Limited      bool              `json:"limited"`
	NewerReceipt *time.Time        `json:"newer_receipt_at,omitempty"`
	Samples      []collectorSample `json:"samples"`
}

// The first receipt in the indexed query can be an older buffered sample.
// Compare adjacent observations only within a complete receipt window.
func collectorHistory(ordered []observation, lastReceipt time.Time) *collectorWindow {
	w := &collectorWindow{Limited: len(ordered) > maxInventorySamples, Samples: []collectorSample{}}
	if len(ordered) == 0 {
		return w
	}
	if lastReceipt.After(ordered[0].Received) {
		w.NewerReceipt = &lastReceipt
	}
	n := min(len(ordered), 2)
	if w.Limited {
		n = 1
	}
	for _, sample := range ordered[:n] {
		w.Samples = append(w.Samples, collectorSample{
			Revision: sample.Revision, Observed: sample.Observed, Received: sample.Received,
			Pending: sample.Pending, Refused: sample.Refused, Quarantined: sample.Quarantined,
		})
	}
	return w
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
		freshness := readingFreshness(now.Sub(latest.Last), truncated)
		check := func(total, available *uint64) string {
			if capacityCoverage(total, available) != "present" || freshness == "clock" {
				return "unknown"
			}
			if freshness == "limited" {
				return "incomplete"
			}
			if freshness == "stale" {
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
	owner := err == nil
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
	samples, err := s.inventorySamples(ctx, s.db, source, high, owner)
	if err != nil {
		reply(w, nil, err)
		return
	}
	var lastReceipt time.Time
	if owner && len(samples) > 0 {
		lastReceipt = samples[0].Received
	}
	// inventoryVersions sorts the bounded receipt window in place.
	history := inventoryVersions(samples, source)
	if owner {
		history.Collector = collectorHistory(samples, lastReceipt)
	}
	now := time.Now().UTC()
	limited := len(samples) > maxInventorySamples
	history.assess(now, limited)
	if len(samples) > 0 {
		history.Coverage = coverageFor(samples[0], now, limited)
	}
	err = s.db.QueryRowContext(ctx, `SELECT (SELECT collection_mask FROM sources WHERE workspace_id=? AND location_id=? AND source_id=? AND revoked_at IS NULL)`,
		s.workspace, s.location, source).Scan(&history.Readings)
	if err != nil {
		reply(w, nil, err)
		return
	}
	history.Decisions, err = s.inventoryDecisions(ctx, source)
	if err == nil && owner {
		// A missing optional history is distinct from a successful empty lookup.
		// Keep readings and decisions available if this query times out.
		gapCtx, stop := context.WithTimeout(ctx, time.Second)
		defer stop()
		if reporting, gapErr := s.sourceReporting(gapCtx, source); gapErr == nil {
			history.Reporting = reporting
		}
	}
	reply(w, history, err)
}

type inventoryReader interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func (s *Server) inventorySamples(ctx context.Context, db inventoryReader, source, high uint64, includeCollector bool) ([]observation, error) {
	// Match the source_window index and bound the work before reordering.
	fields := "revision,observed_at,linux_arch,logical_cpus,memory_total_mib,memory_available_mib,spool_total_mib,spool_available_mib"
	if includeCollector {
		fields += ",received_at,pending,refused,quarantined"
	}
	rows, err := db.QueryContext(ctx, "SELECT "+fields+`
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
		values := []any{&sample.Revision, &sample.Observed, &sample.Arch, &sample.CPUs, &sample.MemoryTotal, &sample.MemoryAvailable, &sample.SpoolTotal, &sample.SpoolAvailable}
		if includeCollector {
			values = append(values, &sample.Received, &sample.Pending, &sample.Refused, &sample.Quarantined)
		}
		if err := rows.Scan(values...); err != nil {
			return nil, err
		}
		samples = append(samples, sample)
	}
	return samples, rows.Err()
}

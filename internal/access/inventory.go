package access

import (
	"context"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"time"
)

const maxInventorySamples = 2048
const maxInventoryVersions = 50

// A version groups consecutive observations of the same inventory. The
// revision identifies the first supporting event within the read window.
type inventoryVersion struct {
	Revision uint64    `json:"revision,string"`
	First    time.Time `json:"first_observed"`
	Last     time.Time `json:"last_observed"`
	Samples  int       `json:"samples"`
	Arch     string    `json:"linux_arch,omitempty"`
	CPUs     uint16    `json:"logical_cpus,omitempty"`
}

type inventoryHistory struct {
	Source   uint64             `json:"source,string"`
	Versions []inventoryVersion `json:"versions"`
	Partial  bool               `json:"partial"`
}

func inventoryVersions(samples []observation, source uint64) inventoryHistory {
	history := inventoryHistory{Source: source, Versions: []inventoryVersion{}}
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
	for _, event := range samples {
		var arch string
		var cpus uint16
		if event.Arch != nil && event.CPUs != nil && *event.Arch != "" && *event.CPUs > 0 {
			arch, cpus = *event.Arch, *event.CPUs
		}
		n := len(history.Versions)
		if n > 0 {
			v := &history.Versions[n-1]
			if v.Arch == arch && v.CPUs == cpus {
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
			Revision: event.Revision, First: event.Observed, Last: event.Observed,
			Samples: 1, Arch: arch, CPUs: cpus,
		})
	}
	return history
}

func (s *Server) inventory(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	high, err := s.watermark(ctx, s.sessionDigest(cookie(r, sessionCookie)))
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
	// Match the source_window index and bound the work before reordering.
	rows, err := s.db.QueryContext(ctx, `SELECT revision,observed_at,linux_arch,logical_cpus
 FROM heartbeats WHERE workspace_id=? AND location_id=? AND source_id=?
 AND received_at>=UTC_TIMESTAMP(6)-INTERVAL 1 DAY AND received_at<=UTC_TIMESTAMP(6)
 AND revision<=? ORDER BY received_at DESC,revision DESC LIMIT ?`,
		s.workspace, s.location, source, high, maxInventorySamples+1)
	if err != nil {
		reply(w, nil, err)
		return
	}
	defer rows.Close()
	var samples []observation
	for rows.Next() {
		var sample observation
		if err := rows.Scan(&sample.Revision, &sample.Observed, &sample.Arch, &sample.CPUs); err != nil {
			reply(w, nil, err)
			return
		}
		samples = append(samples, sample)
	}
	if err := rows.Err(); err != nil {
		reply(w, nil, err)
		return
	}
	reply(w, inventoryVersions(samples, source), nil)
}

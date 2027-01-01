// Command capacity reviews aggregate single-node observations offline.
// It never generates traffic or changes the deployment.
package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
	"time"
)

const maxMinutes = 31 * 24 * 60
const maxBytes = 12 << 20

var invalid = errors.New("invalid capacity report")

type check struct {
	Name     string `json:"metric"`
	Limit    uint64 `json:"target"`
	Worst    uint64 `json:"worst_observed"`
	Exceeded int    `json:"minutes_outside_target"`
	First    *int   `json:"first_outside_offset,omitempty"`
}
type report struct {
	Minimum   uint64 `json:"minimum_requests_per_minute"`
	offered   []uint64
	Workload  uint64  `json:"workload"`
	Method    string  `json:"method"`
	Expected  int     `json:"expected_minutes"`
	Observed  int     `json:"observed_minutes"`
	Missing   int     `json:"missing_minutes"`
	BelowLoad int     `json:"minutes_below_workload"`
	Checks    []check `json:"checks"`
	Decision  string  `json:"assessment"`
}

// Unsigned decimal fields only. Bound the work per record before parsing.
func fields(line string, n int) ([]uint64, error) {
	parts := strings.Split(line, ",")
	if len(parts) != n {
		return nil, invalid
	}
	out := make([]uint64, n)
	for i, p := range parts {
		if p == "" || len(p) > 12 || (len(p) > 1 && p[0] == '0') || p[0] < '0' || p[0] > '9' {
			return nil, invalid
		}
		v, err := strconv.ParseUint(p, 10, 64)
		if err != nil {
			return nil, invalid
		}
		out[i] = v
	}
	return out, nil
}

func read(input io.Reader, now time.Time) (report, error) {
	var result report
	limited := &io.LimitedReader{R: input, N: maxBytes + 1}
	s := bufio.NewScanner(limited)
	s.Buffer(make([]byte, 512), 512)
	if !s.Scan() {
		return result, invalid
	}
	header := strings.SplitN(s.Text(), ",", 3)
	if len(header) != 3 || header[0] != "WCB1" || (header[1] != "native" && header[1] != "compose" && header[1] != "kubernetes") {
		return result, invalid
	}
	v, err := fields(header[2], 11)
	if err != nil {
		return result, invalid
	}
	workload, start, minutes, rate := v[0], v[1], v[2], v[3]
	if workload == 0 || start < 946684800 || start%60 != 0 || minutes == 0 || minutes > maxMinutes || start+minutes*60 > uint64(now.Unix()) || rate == 0 || v[4] == 0 || v[5] == 0 || v[5] > 10000 || v[6] == 0 || v[10] > 10000 {
		return result, invalid
	}
	result.Workload = workload
	result.Method = header[1]
	result.Minimum = rate
	result.offered = make([]uint64, minutes)
	result.Expected = int(minutes)
	for i, name := range []string{"p95_ms", "peak_cpu_basis_points", "peak_memory_mib", "peak_queue", "disk_growth_kib", "network_kib", "failure_basis_points"} {
		result.Checks = append(result.Checks, check{Name: name, Limit: v[i+4]})
	}
	previous := -1
	for s.Scan() {
		row, err := fields(s.Text(), 10)
		if err != nil || row[0] != workload || row[1] < start || row[1]%60 != 0 || row[1] >= start+minutes*60 || row[2] == 0 || row[3] > row[2] || row[5] > 10000 || row[6] == 0 {
			return report{}, invalid
		}
		offset := int((row[1] - start) / 60)
		if offset <= previous {
			return report{}, invalid
		}
		previous = offset
		result.offered[offset] = row[2]
		result.Observed++
		if row[2] < rate {
			result.BelowLoad++
		}
		// Round failure basis points up so a small nonzero loss cannot disappear.
		values := append(row[4:], (row[3]*10000+row[2]-1)/row[2])
		for i, value := range values {
			c := &result.Checks[i]
			c.Worst = max(c.Worst, value)
			if value > c.Limit {
				if c.First == nil {
					c.First = &offset
				}
				c.Exceeded++
			}
		}
	}
	if s.Err() != nil || limited.N == 0 || result.Observed == 0 {
		return report{}, invalid
	}
	result.Missing = result.Expected - result.Observed
	result.Decision = "within_reported_targets"
	for _, c := range result.Checks {
		if c.Exceeded > 0 {
			result.Decision = "review_single_node_pressure"
			break
		}
	}
	if result.Missing > 0 || result.BelowLoad > 0 {
		result.Decision = "insufficient_coverage"
	}
	return result, nil
}

func main() {
	var summary any
	var err error
	if len(os.Args) == 1 {
		summary, err = read(os.Stdin, time.Now())
	} else if (len(os.Args) == 4 || len(os.Args) == 5) && os.Args[1] == "compare" {
		summary, err = compareCosts(os.Args[2:], time.Now())
	} else {
		fmt.Fprintln(os.Stderr, "supply WCB1 on standard input or use capacity compare NATIVE COMPOSE [KUBERNETES]")
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "capacity input rejected")
		os.Exit(1)
	}
	if json.NewEncoder(os.Stdout).Encode(summary) != nil {
		os.Exit(1)
	}
}

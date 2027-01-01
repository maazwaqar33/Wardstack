package main

import (
	"bufio"
	"os"
	"slices"
	"strings"
	"time"
)

type cost struct {
	Capacity       report `json:"capacity"`
	Currency       string `json:"currency"`
	Infrastructure uint64 `json:"infrastructure_minor"`
	Storage        uint64 `json:"storage_minor"`
	Network        uint64 `json:"network_minor"`
	Labor          uint64 `json:"labor_minor"`
	Other          uint64 `json:"other_minor"`
	Minutes        uint64 `json:"operator_minutes"`
	Total          uint64 `json:"total_minor"`
	Comparison     string `json:"comparison"`
	Difference     *int64 `json:"delta_from_native_minor"`
}

func costFile(path string, now time.Time) (cost, error) {
	var c cost
	st, err := os.Lstat(path)
	if err != nil || !st.Mode().IsRegular() || st.Size() > maxBytes+512 {
		return c, invalid
	}
	file, err := os.Open(path)
	if err != nil {
		return c, invalid
	}
	defer file.Close()
	after, err := file.Stat()
	if err != nil || !os.SameFile(st, after) {
		return c, invalid
	}
	reader := bufio.NewReaderSize(file, 512)
	line, err := reader.ReadSlice('\n')
	if err != nil {
		return c, invalid
	}
	header := strings.SplitN(strings.TrimSuffix(strings.TrimSuffix(string(line), "\n"), "\r"), ",", 3)
	if len(header) != 3 || header[0] != "WCC1" || len(header[1]) != 3 {
		return c, invalid
	}
	for _, ch := range header[1] {
		if ch < 'A' || ch > 'Z' {
			return c, invalid
		}
	}
	v, err := fields(header[2], 6)
	if err != nil {
		return c, err
	}
	c.Currency = header[1]
	c.Infrastructure, c.Storage, c.Network, c.Labor, c.Other, c.Minutes = v[0], v[1], v[2], v[3], v[4], v[5]
	c.Total = c.Infrastructure + c.Storage + c.Network + c.Labor + c.Other
	c.Capacity, err = read(reader, now)
	return c, err
}

// Separate comparison eligibility from the reported costs. An optional
// deployment cannot obscure the results for native and Compose.
func compareCosts(paths []string, now time.Time) ([]cost, error) {
	methods := []string{"native", "compose", "kubernetes"}
	out := make([]cost, 0, len(paths))
	for i, path := range paths {
		c, err := costFile(path, now)
		if err != nil || c.Capacity.Method != methods[i] {
			return nil, invalid
		}
		if i == 0 {
			c.Comparison = "baseline"
		} else {
			base := out[0]
			a, b := base.Capacity, c.Capacity
			if c.Currency != base.Currency || a.Workload != b.Workload || a.Expected != b.Expected || a.Minimum != b.Minimum {
				return nil, invalid
			}
			for j, m := range a.Checks {
				if m.Limit != b.Checks[j].Limit {
					return nil, invalid
				}
			}
			switch {
			case a.Decision == "insufficient_coverage" || b.Decision == "insufficient_coverage":
				c.Comparison = "insufficient_coverage"
			case !slices.Equal(a.offered, b.offered):
				c.Comparison = "different_offered_load"
			case a.Decision != "within_reported_targets" || b.Decision != "within_reported_targets":
				c.Comparison = "outside_targets"
			default:
				delta := int64(c.Total) - int64(base.Total)
				c.Difference = &delta
				c.Comparison = "comparable"
			}
		}
		out = append(out, c)
	}
	return out, nil
}

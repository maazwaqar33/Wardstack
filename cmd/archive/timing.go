package main

import "time"

// The UTC timestamps describe the operation on the recovery host. Elapsed
// time uses the monotonic readings retained by time.Now until conversion.
type archiveTiming struct {
	Operation     string    `json:"operation"`
	SnapshotAt    time.Time `json:"snapshot_at"`
	StartedAt     time.Time `json:"started_at"`
	FinishedAt    time.Time `json:"finished_at"`
	ElapsedMS     int64     `json:"elapsed_ms"`
	SnapshotAgeMS *int64    `json:"snapshot_age_ms"`
	ClockWarnings []string  `json:"clock_warnings"`
}

const clockTolerance = time.Second

func outsideClockWindow(observed, before, after time.Time) bool {
	return observed.Before(before.UTC().Add(-clockTolerance)) || observed.After(after.UTC().Add(clockTolerance))
}

func measureTiming(started, finished, snapshot time.Time, recovery *recoveryReport) *archiveTiming {
	elapsed := finished.Sub(started)
	report := &archiveTiming{
		Operation:     "verify",
		SnapshotAt:    snapshot.UTC(),
		StartedAt:     started.UTC(),
		FinishedAt:    finished.UTC(),
		ElapsedMS:     elapsed.Milliseconds(),
		ClockWarnings: []string{},
	}
	warn := func(code string) { report.ClockWarnings = append(report.ClockWarnings, code) }
	if report.SnapshotAt.After(report.StartedAt) {
		warn("snapshot_after_start")
	}
	wall := report.FinishedAt.Sub(report.StartedAt)
	if wall < 0 || (wall-elapsed).Abs() > clockTolerance {
		warn("host_clock_changed")
	}
	if recovery != nil {
		report.Operation = "restore"
		if recovery.clockSkew {
			warn("database_clock_skew")
		}
		if recovery.AsOf.Before(report.SnapshotAt) {
			warn("expiry_before_snapshot")
		}
	}
	// Preserve zero for a genuinely new snapshot. With uncertain clocks leave
	// the age null. Unix milliseconds also cover dates beyond Duration's range.
	if len(report.ClockWarnings) == 0 {
		age := report.StartedAt.UnixMilli() - report.SnapshotAt.UnixMilli()
		report.SnapshotAgeMS = &age
	}
	return report
}

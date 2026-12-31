package notification

const (
	ExitClear       = 0
	ExitRecent      = 1
	ExitPersistent  = 2
	ExitIncomplete  = 3
	ExitUnavailable = 4
)

type CheckResult struct {
	Status    string `json:"status"`
	Workspace uint64 `json:"workspace,string"`
	Location  uint64 `json:"location,string"`
	Threshold int    `json:"threshold_minutes"`
	FailureReading
}

// Classify applies the same precedence to the worker's observation and
// the supervisor's input. Counts may overlap but must cover the total.
func (c FailureCounts) Classify() (string, int) {
	remaining := c.Unresolved
	for _, count := range [...]uint64{c.Persistent, c.Recent, c.Unknown} {
		if count > c.Unresolved {
			return "unavailable", ExitUnavailable
		}
		// Subtract with saturation so malformed counts cannot overflow a sum.
		remaining -= min(remaining, count)
	}
	switch {
	case remaining != 0:
		return "unavailable", ExitUnavailable
	case c.Persistent > 0:
		return "persistent", ExitPersistent
	case c.Unknown > 0:
		return "incomplete", ExitIncomplete
	case c.Recent > 0:
		return "recent", ExitRecent
	default:
		return "clear", ExitClear
	}
}

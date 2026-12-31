package main

import (
	"encoding/json"
	"errors"
	"io"
	"os"
	"strconv"
	"time"

	bolterrors "go.etcd.io/bbolt/errors"

	"github.com/maazwaqar33/Wardstack/internal/notification"
	"github.com/maazwaqar33/Wardstack/internal/receiver"
	"github.com/maazwaqar33/Wardstack/internal/secure"
)

// Project only operator-visible fields. Never serialize an episode directly:
// its binding and the original delivery payload belong to the sender.
type statusResult struct {
	Status  string        `json:"status"`
	Episode *statusDetail `json:"episode,omitempty"`
}

type statusDetail struct {
	Workspace uint64       `json:"workspace,string"`
	Location  uint64       `json:"location,string"`
	Threshold int          `json:"threshold_minutes"`
	Last      time.Time    `json:"last_observed_at"`
	Active    bool         `json:"active"`
	Pending   *retryStatus `json:"pending,omitempty"`
}

type retryStatus struct {
	Transition string     `json:"transition"`
	Observed   time.Time  `json:"observed_at"`
	State      string     `json:"state"`
	Remaining  int        `json:"attempts_remaining"`
	RetryAt    *time.Time `json:"retry_at,omitempty"`
}

func scopeID(setting string) (uint64, bool) {
	raw := os.Getenv(setting)
	id, err := strconv.ParseUint(raw, 10, 64)
	return id, err == nil && id != 0 && strconv.FormatUint(id, 10) == raw
}

func inspectStatus() (statusResult, int) {
	ws, wsOK := scopeID("WARDSTACK_WORKSPACE")
	loc, locOK := scopeID("WARDSTACK_LOCATION")
	threshold, thresholdErr := notification.FailureMinutes()
	addr, addrErr := secure.Address(os.Getenv("WARDSTACK_ALERT_ADDR"))
	if !wsOK || !locOK || thresholdErr != nil || addrErr != nil {
		return statusResult{Status: "invalid_config"}, 2
	}
	db, err := openState(os.Getenv("WARDSTACK_ALERT_STATE"), true)
	switch {
	case errors.Is(err, errConfig):
		return statusResult{Status: "invalid_config"}, 2
	case errors.Is(err, os.ErrNotExist):
		return statusResult{Status: "missing"}, 3
	case errors.Is(err, bolterrors.ErrTimeout):
		return statusResult{Status: "busy"}, 4
	case err != nil:
		return statusResult{Status: "invalid"}, 1
	}
	defer db.Close()

	scope := notification.CheckResult{Workspace: ws, Location: loc, Threshold: threshold}
	var s episode
	if s.load(db, receiver.EndpointURL(addr, alertPath), scope) != nil {
		return statusResult{Status: "invalid"}, 1
	}
	if s.Last.IsZero() {
		// A sender can open its database before accepting its first reading.
		return statusResult{Status: "missing"}, 3
	}
	return describe(s, scope, time.Now().UTC())
}

func describe(s episode, scope notification.CheckResult, now time.Time) (statusResult, int) {
	if s.Last.Sub(now) > maxSkew {
		return statusResult{Status: "invalid"}, 1
	}
	detail := &statusDetail{
		Workspace: scope.Workspace, Location: scope.Location, Threshold: scope.Threshold,
		Last: s.Last, Active: s.Active,
	}
	if p := s.Pending; p != nil {
		// Permanent rejection also consumes the remaining budget. Count
		// cannot reliably tell us how many requests reached the receiver.
		retry := &retryStatus{
			Transition: p.Reading.Status, Observed: p.Reading.Observed,
			Remaining: maxAttempts - p.Count,
		}
		if retry.Remaining == 0 {
			retry.State = "exhausted"
		} else {
			retry.RetryAt = &p.Next
			retry.State = "waiting"
			if !now.Before(p.Next) {
				retry.State = "due"
			}
		}
		detail.Pending = retry
	}
	if now.Sub(s.Last) > maxAge {
		return statusResult{Status: "stale", Episode: detail}, 5
	}
	return statusResult{Status: "current", Episode: detail}, 0
}

func writeStatus(out io.Writer, result statusResult, code int) int {
	if err := json.NewEncoder(out).Encode(result); err != nil {
		return 1
	}
	return code
}

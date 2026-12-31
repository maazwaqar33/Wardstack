package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"os"
	"strconv"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/notification"
	"github.com/maazwaqar33/Wardstack/internal/store"
)

const (
	exitClear       = 0
	exitRecent      = 1
	exitPersistent  = 2
	exitIncomplete  = 3
	exitUnavailable = 4
)

type checkResult struct {
	Status    string `json:"status"`
	Workspace uint64 `json:"workspace,string"`
	Location  uint64 `json:"location,string"`
	Threshold int    `json:"threshold_minutes"`
	notification.FailureReading
}

// Never report zero counts on a failed read or include underlying driver errors.
func unavailable(out io.Writer, reason string) int {
	_ = json.NewEncoder(out).Encode(struct {
		Status string `json:"status"`
		Reason string `json:"reason"`
	}{"unavailable", reason})
	return exitUnavailable
}

func checkID(raw, setting string) (uint64, bool) {
	id, err := strconv.ParseUint(raw, 10, 64)
	configured, set := os.LookupEnv(setting)
	return id, err == nil && id > 0 && strconv.FormatUint(id, 10) == raw && (!set || configured == raw)
}

func checkDelivery(parent context.Context, out io.Writer, workspace, location string) int {
	ws, validWorkspace := checkID(workspace, "WARDSTACK_WORKSPACE")
	loc, validLocation := checkID(location, "WARDSTACK_LOCATION")
	if !validWorkspace || !validLocation {
		return unavailable(out, "invalid_scope")
	}
	threshold, err := notification.FailureMinutes()
	if err != nil {
		return unavailable(out, "invalid_threshold")
	}
	scope := notification.Scope{Workspace: ws, Location: loc, ThresholdMinutes: threshold}
	ctx, cancel := context.WithTimeout(parent, 5*time.Second)
	defer cancel()
	reading, err := readDeliveryFailures(ctx, scope)
	switch {
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		return unavailable(out, "timeout")
	case ctx.Err() != nil:
		return unavailable(out, "canceled")
	case err != nil:
		return unavailable(out, "read_failed")
	}

	result := checkResult{Workspace: ws, Location: loc, Threshold: threshold, FailureReading: reading}
	var code int
	// Categories overlap. Never mask a confirmed persistent failure with
	// another destination's unknown age, or call an unknown age recent.
	switch {
	case reading.Persistent > 0:
		result.Status, code = "persistent", exitPersistent
	case reading.Unknown > 0:
		result.Status, code = "incomplete", exitIncomplete
	case reading.Recent > 0:
		result.Status, code = "recent", exitRecent
	case reading.Unresolved == 0:
		result.Status, code = "clear", exitClear
	default:
		return unavailable(out, "read_failed")
	}
	if err := json.NewEncoder(out).Encode(result); err != nil {
		return exitUnavailable
	}
	return code
}

func readDeliveryFailures(ctx context.Context, scope notification.Scope) (notification.FailureReading, error) {
	db, err := store.Open(ctx, "wardstack_notify_reader")
	if err != nil {
		return notification.FailureReading{}, err
	}
	defer db.Close()
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return notification.FailureReading{}, err
	}
	defer tx.Rollback()
	reading, err := scope.ReadFailures(ctx, tx)
	if err != nil {
		return notification.FailureReading{}, err
	}
	return reading, tx.Commit()
}

// Command delivery-alert consumes a supervisor observation or inspects
// local alert state. It never connects to MySQL or invokes the worker.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/notification"
	"github.com/maazwaqar33/Wardstack/internal/receiver"
)

const alertPath = "/v1/wardstack/delivery-alerts"

var (
	errInvalid     = errors.New("invalid check output, scope or exit status")
	errUnavailable = errors.New("delivery check unavailable")
	errIncomplete  = errors.New("failure ages incomplete")
	errStale       = errors.New("stale, repeated or future observation")
	errConfig      = errors.New("invalid delivery alert configuration")
	errState       = errors.New("cannot use delivery alert state, check binding, permissions and lock")
)

// The check's original JSON is the wire format. Re-encoding also rejects
// missing zero fields, nulls, duplicate keys, extra data and substituted types.
func exactJSON(data []byte, dst any) bool {
	if json.Unmarshal(data, dst) != nil {
		return false
	}
	encoded, err := json.Marshal(dst)
	return err == nil && bytes.Equal(data, encoded)
}

// A supervisor that leaves stdin open must not stall the next observation.
// Only the read may outlive the deadline, and the command exits on timeout.
func readCheck(ctx context.Context, in io.Reader, code int) (notification.CheckResult, error) {
	var r notification.CheckResult
	const limit = 4096
	input := make(chan []byte, 1)
	go func() {
		data, err := io.ReadAll(io.LimitReader(in, limit+1))
		if err != nil {
			data = nil
		}
		input <- data
	}()
	var raw []byte
	select {
	case raw = <-input:
	case <-time.After(5 * time.Second):
		return r, errInvalid
	case <-ctx.Done():
		return r, errUnavailable
	}
	if len(raw) == 0 || len(raw) > limit {
		return r, errInvalid
	}
	raw = bytes.TrimSpace(raw)
	if code == notification.ExitUnavailable {
		var failure struct {
			Status string `json:"status"`
			Reason string `json:"reason"`
		}
		if exactJSON(raw, &failure) && failure.Status == "unavailable" && failure.Reason != "" {
			return r, errUnavailable
		}
		return r, errInvalid
	}
	if !exactJSON(raw, &r) || r.Observed.IsZero() || r.Observed.Location() != time.UTC {
		return r, errInvalid
	}
	status, expected := r.Classify()
	threshold, err := notification.FailureMinutes()
	if err != nil || r.Threshold != threshold || r.Status != status || code != expected ||
		r.Workspace == 0 || os.Getenv("WARDSTACK_WORKSPACE") != strconv.FormatUint(r.Workspace, 10) ||
		r.Location == 0 || os.Getenv("WARDSTACK_LOCATION") != strconv.FormatUint(r.Location, 10) {
		return r, errInvalid
	}
	return r, nil
}

func run(ctx context.Context, in io.Reader, code int) error {
	for _, setting := range os.Environ() {
		if strings.HasPrefix(setting, "WARDSTACK_DB_") || strings.HasPrefix(setting, "WARDSTACK_NOTIFY_READER_") ||
			strings.HasPrefix(setting, "WARDSTACK_WEBHOOK_") || strings.HasPrefix(setting, "WARDSTACK_SMTP_") {
			return errConfig
		}
	}
	r, err := readCheck(ctx, in, code)
	if err != nil {
		return err
	}
	if ctx.Err() != nil {
		return errUnavailable
	}
	client, err := receiver.New(os.Getenv("WARDSTACK_ALERT_ADDR"), os.Getenv("WARDSTACK_ALERT_CA"),
		os.Getenv("WARDSTACK_ALERT_CERT"), os.Getenv("WARDSTACK_ALERT_KEY"), alertPath)
	if err != nil {
		return errConfig
	}
	db, err := openState(os.Getenv("WARDSTACK_ALERT_STATE"), false)
	if err != nil {
		return errState
	}
	defer db.Close()
	return process(ctx, db, client, r)
}

func main() {
	status := flag.Bool("status", false, "inspect local alert state as JSON without sending")
	send := flag.Bool("send", false, "enable independent delivery alerts for this observation")
	code := flag.Int("check-exit", -1, "exit code of the notify -check command that supplied stdin")
	flag.Parse()
	// Explicit false values still select a mode and must never fall through
	// to a send or allow a check input flag during inspection.
	var statusSet, inputSet bool
	flag.Visit(func(f *flag.Flag) {
		switch f.Name {
		case "status":
			statusSet = true
		case "send", "check-exit":
			inputSet = true
		}
	})
	if statusSet {
		if !*status || inputSet || flag.NArg() != 0 {
			os.Exit(writeStatus(os.Stdout, statusResult{Status: "invalid_options"}, 2))
		}
		result, exit := inspectStatus()
		os.Exit(writeStatus(os.Stdout, result, exit))
	}
	if !*send || flag.NArg() != 0 || *code < 0 || *code > notification.ExitUnavailable {
		fmt.Fprintln(os.Stderr, "use delivery-alert -status or -send -check-exit CODE with notify -check output on stdin")
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	err := run(ctx, os.Stdin, *code)
	stop()
	if err == nil {
		return
	}
	fmt.Fprintln(os.Stderr, err)
	switch err {
	case errInvalid, errConfig:
		os.Exit(2)
	case errIncomplete:
		os.Exit(3)
	case errUnavailable:
		os.Exit(4)
	case errStale:
		os.Exit(5)
	default:
		os.Exit(1)
	}
}

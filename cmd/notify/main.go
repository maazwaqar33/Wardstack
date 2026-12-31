// Command notify delivers queued alerts or checks for delivery failures.
package main

import (
	"context"
	"database/sql"
	"errors"
	"flag"
	"io"
	"log"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/notification"
	"github.com/maazwaqar33/Wardstack/internal/store"
)

func (q queue) batch(ctx context.Context, send func(context.Context, job) error, routing policy) error {
	var incomplete bool
	for i := 0; i < 10 && ctx.Err() == nil; i++ {
		j, err := q.claim(ctx, routing, i)
		if errors.Is(err, sql.ErrNoRows) {
			break
		}
		if err != nil {
			return errors.New("cannot claim notification")
		}
		if j.failure != "" {
			log.Printf("incident %d recipient %d: %s", j.id, j.recipient, j.failure)
			incomplete = true
			continue
		}
		status, err := q.finish(ctx, j, send(ctx, j))
		if err != nil {
			return errors.New("could not record delivery outcome")
		}
		log.Printf("incident %d recipient %d: %s (attempt %d)", j.id, j.recipient, status, j.attempt)
		incomplete = incomplete || status != "accepted"
	}
	if incomplete {
		return errors.New("check notification delivery status")
	}
	return nil
}

// Keep the original spelling for the check's decimal scope validation.
// Never allow a following mode flag to be consumed as a missing ID.
func scopeFlag(flags *flag.FlagSet, name string) *string {
	var value string
	flags.Func(name, name+" ID", func(raw string) error {
		if value != "" || raw == "" || raw[0] == '-' {
			return errors.New("expected a single scope ID")
		}
		value = raw
		return nil
	})
	return &value
}

func run(args []string) int {
	flags := flag.NewFlagSet("notify", flag.ContinueOnError)
	flags.SetOutput(io.Discard) // Never echo an invalid argument into supervisor logs.
	workspace := scopeFlag(flags, "workspace")
	location := scopeFlag(flags, "location")
	var check bool
	flags.BoolFunc("check", "read delivery failure counts as JSON without running a batch", func(raw string) error {
		enabled, err := strconv.ParseBool(raw)
		if err != nil || !enabled || check {
			return errors.New("use -check once without a false value")
		}
		check = true
		return nil
	})
	watch := flags.Bool("watch", false, "check for due notifications every 15 seconds")
	retry := flags.Uint64("retry", 0, "requeue failed recipients of an active incident and exit without sending")
	recipient := flags.Int("recipient", 0, "with -retry, target one failed mailbox (1-8), escalation (9), or webhook (10)")
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			flags.SetOutput(os.Stderr)
			flags.Usage()
			return 0
		}
		// Parsing may have stopped before reaching the check flag.
		for _, arg := range args {
			if name, _, _ := strings.Cut(arg, "="); name == "-check" || name == "--check" {
				return unavailable(os.Stdout, "invalid_options")
			}
		}
		log.Print("invalid notify options, use -help")
		return 2
	}
	set := make(map[string]bool)
	flags.Visit(func(f *flag.Flag) { set[f.Name] = true })
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if check {
		if set["watch"] || set["retry"] || set["recipient"] || flags.NArg() != 0 {
			return unavailable(os.Stdout, "invalid_options")
		}
		return checkDelivery(ctx, os.Stdout, *workspace, *location)
	}
	ws, wsErr := strconv.ParseUint(*workspace, 0, 64)
	loc, locErr := strconv.ParseUint(*location, 0, 64)
	if set["recipient"] && (!set["retry"] || *recipient < 1 || *recipient > webhookRecipient) {
		log.Print("use -recipient 1 through 10 together with -retry ID")
		return 1
	}
	if wsErr != nil || locErr != nil || ws == 0 || loc == 0 || flags.NArg() != 0 || (set["retry"] && (*retry == 0 || *watch)) {
		log.Print("provide positive workspace and location IDs and either -watch or -retry ID for optional modes")
		return 1
	}
	if err := runWorker(ctx, ws, loc, *retry, *recipient, *watch); err != nil {
		log.Print(err)
		return 1
	}
	return 0
}

func runWorker(ctx context.Context, workspace, location, retry uint64, recipient int, watch bool) error {
	db, err := store.Open(ctx, "wardstack_notify")
	if err != nil {
		return err
	}
	defer db.Close()
	q := queue{db, workspace, location}
	if retry != 0 {
		return q.rearm(ctx, retry, recipient)
	}
	failureMinutes, err := notification.FailureMinutes()
	if err != nil {
		return err
	}
	hook, err := loadWebhook()
	if err != nil {
		return err
	}
	relay, err := loadRelay()
	if err != nil {
		return err
	}
	primary := ""
	if relay != nil {
		primary = relay.to
	} else if hook == nil {
		return errors.New("configure an approved mail relay or private webhook")
	}
	routing, err := loadPolicy(primary)
	if err != nil {
		return err
	}
	routing.hook = hook
	if (hook != nil || len(routing.recipients) > 1 || routing.minutes != 0) && (os.Getenv("WARDSTACK_WORKSPACE") != strconv.FormatUint(workspace, 10) ||
		os.Getenv("WARDSTACK_LOCATION") != strconv.FormatUint(location, 10)) {
		return errors.New("webhooks, additional recipients and escalation require WARDSTACK_WORKSPACE and WARDSTACK_LOCATION matching the worker flags")
	}
	send := func(ctx context.Context, j job) error {
		if j.recipient == webhookRecipient {
			return hook.send(ctx, j)
		}
		destination := *relay
		destination.to = j.destination
		return destination.send(ctx, j)
	}
	var nextReport time.Time
	for {
		err = q.batch(ctx, send, routing)
		if time.Now().After(nextReport) && ctx.Err() == nil {
			if reportErr := q.reportFailure(ctx, failureMinutes); reportErr != nil {
				err = errors.Join(err, reportErr)
			}
			nextReport = time.Now().Add(15 * time.Minute)
		}
		if ctx.Err() != nil {
			return nil
		}
		if !watch {
			return err
		}
		if err != nil {
			log.Print(err)
		}
		select {
		case <-ctx.Done():
			return nil
		case <-time.After(15 * time.Second):
		}
	}
}

func main() {
	os.Exit(run(os.Args[1:]))
}

// Command notify delivers independently queued local relay alerts.
package main

import (
	"context"
	"database/sql"
	"errors"
	"flag"
	"log"
	"os"
	"os/signal"
	"strconv"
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

func run() error {
	workspace := flag.Uint64("workspace", 0, "workspace ID")
	location := flag.Uint64("location", 0, "location ID")
	watch := flag.Bool("watch", false, "check for due notifications every 15 seconds")
	retry := flag.Uint64("retry", 0, "requeue failed recipients of an active incident and exit without sending")
	recipient := flag.Int("recipient", 0, "with -retry, target one failed mailbox (1-8), escalation (9), or webhook (10)")
	flag.Parse()
	retrySet, recipientSet := false, false
	flag.Visit(func(f *flag.Flag) {
		if f.Name == "retry" {
			retrySet = true
		}
		if f.Name == "recipient" {
			recipientSet = true
		}
	})
	if recipientSet && (!retrySet || *recipient < 1 || *recipient > webhookRecipient) {
		return errors.New("use -recipient 1 through 10 together with -retry ID")
	}
	if *workspace == 0 || *location == 0 || flag.NArg() != 0 || (retrySet && (*retry == 0 || *watch)) {
		return errors.New("provide positive workspace and location IDs and either -watch or -retry ID for optional modes")
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	db, err := store.Open(ctx, "wardstack_notify")
	if err != nil {
		return err
	}
	defer db.Close()
	q := queue{db, *workspace, *location}
	if retrySet {
		return q.rearm(ctx, *retry, *recipient)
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
	if (hook != nil || len(routing.recipients) > 1 || routing.minutes != 0) && (os.Getenv("WARDSTACK_WORKSPACE") != strconv.FormatUint(*workspace, 10) ||
		os.Getenv("WARDSTACK_LOCATION") != strconv.FormatUint(*location, 10)) {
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
		if !*watch {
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
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

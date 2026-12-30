// Command notify delivers a single local relay alert per active incident.
package main

import (
	"context"
	"database/sql"
	"errors"
	"flag"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

func (q queue) batch(ctx context.Context, send func(context.Context, job) error, routing policy) error {
	var incomplete bool
	for i := 0; i < 10 && ctx.Err() == nil; i++ {
		j, err := q.claim(ctx, routing.quiet(time.Now()))
		if errors.Is(err, sql.ErrNoRows) {
			break
		}
		if err != nil {
			return errors.New("cannot claim notification")
		}
		if j.attempt == 0 {
			log.Printf("incident %d: final attempt interrupted", j.id)
			incomplete = true
			continue
		}
		status, err := q.finish(ctx, j, send(ctx, j))
		if err != nil {
			return errors.New("could not record delivery outcome")
		}
		log.Printf("incident %d: %s (attempt %d)", j.id, status, j.attempt)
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
	retry := flag.Uint64("retry", 0, "requeue one failed active incident and exit without sending")
	flag.Parse()
	retrySet := false
	flag.Visit(func(f *flag.Flag) {
		if f.Name == "retry" {
			retrySet = true
		}
	})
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
		return q.rearm(ctx, *retry)
	}
	relay, err := loadRelay()
	if err != nil {
		return err
	}
	routing, err := loadPolicy(relay.to)
	if err != nil {
		return err
	}
	send := func(ctx context.Context, j job) error {
		destination := routing.route(*relay, j)
		return destination.send(ctx, j)
	}
	var nextReport time.Time
	for {
		err = q.batch(ctx, send, routing)
		if time.Now().After(nextReport) && ctx.Err() == nil {
			if reportErr := q.reportFailure(ctx); reportErr != nil {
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

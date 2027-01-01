// Command agent sends a minimal heartbeat or durable Linux samples.
package main

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/json"
	"errors"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/checkin"
	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
	"github.com/maazwaqar33/Wardstack/internal/outbox"
	"github.com/maazwaqar33/Wardstack/internal/secure"
)

func run() error {
	initKey := flag.Bool("init-spool-key", false, "create the configured queue key once")
	watch := flag.Bool("watch", false, "collect and replay once a minute")
	inventory := flag.Bool("inventory", false, "include Linux CPU architecture and logical CPU count")
	memory := flag.Bool("memory", false, "include Linux total and available memory in MiB")
	space := flag.Bool("spool-space", false, "include total and available space on the queue filesystem in MiB")
	flush := flag.Bool("flush", false, "replay one batch without collecting")
	status := flag.Bool("status", false, "show offline queue counts")
	flag.Parse()
	keyPath, dir := os.Getenv("WARDSTACK_SPOOL_KEY"), os.Getenv("WARDSTACK_SPOOL_DIR")
	if flag.NArg() != 0 || ((*flush || *status) && (*inventory || *watch || *memory || *space)) || (*flush && *status) || (*initKey && flag.NFlag() != 1) {
		return errors.New("invalid agent options")
	}
	if *initKey {
		return outbox.CreateKey(keyPath)
	}
	cert, err := secure.Certificate(os.Getenv("WARDSTACK_CERT"), os.Getenv("WARDSTACK_KEY"))
	if err != nil {
		return err
	}
	var queue *outbox.Queue
	if flag.NFlag() > 0 || dir != "" || keyPath != "" {
		key, err := secure.ReadSecret(keyPath)
		if err != nil {
			return err
		}
		queue, err = outbox.Open(dir, key, sha256.Sum256(cert.Certificate[0]))
		clear(key)
		if err != nil {
			return err
		}
		defer queue.Close()
		if *status {
			c, err := queue.Counts()
			if err != nil {
				return err
			}
			return json.NewEncoder(os.Stdout).Encode(c)
		}
	}
	addr, err := secure.Address(os.Getenv("WARDSTACK_CONTROLLER"))
	if err != nil {
		return err
	}
	ca, err := secure.CA(os.Getenv("WARDSTACK_SERVER_CA"))
	if err != nil {
		return err
	}
	client := http.Client{
		Transport:     &http.Transport{TLSClientConfig: &tls.Config{RootCAs: ca, Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS13}},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Timeout:       6 * time.Second,
	}
	defer client.CloseIdleConnections()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	endpoint := "https://" + addr.String()
	if queue != nil {
		options := heartbeat.Collection{CPU: *inventory, Memory: *memory}
		if *space {
			options.SpoolDir = dir
		}
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			err := cycle(ctx, queue, &client, endpoint+"/v1/samples", options, !*flush)
			if !*watch {
				return err
			}
			if err != nil {
				log.Print(err)
			}
			select {
			case <-ctx.Done():
				return nil
			case <-ticker.C:
			}
		}
	}
	return checkin.Once(ctx, &client, endpoint)
}

// Send the newest observation first so replay does not delay recovery.
// Persist before opening a connection. A lost response leaves the ID intact.
func cycle(ctx context.Context, q *outbox.Queue, client *http.Client, url string, inventory heartbeat.Collection, collect bool) error {
	var overflow error
	if collect {
		c, err := q.Counts()
		if err != nil {
			return err
		}
		body, err := heartbeat.Collect(inventory, c.Pending, c.Quarantined, c.Refused)
		if err != nil {
			return err
		}
		overflow = q.Add(body)
		if overflow != nil && !errors.Is(overflow, outbox.ErrFull) {
			return overflow
		}
	}
	ctx, cancel := context.WithTimeout(ctx, 40*time.Second)
	defer cancel()
	for i := 0; i < 64; i++ {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		entry, err := q.Peek(i == 0 && collect && overflow == nil)
		if err != nil {
			return err
		}
		if entry.Key == nil {
			break
		}
		reason := uint16(1)
		if !entry.Corrupt {
			code := checkin.Deliver(ctx, client, url, entry.Body)
			switch code {
			case 204:
				reason = 0
			case 400, 409, 413, 415, http.StatusUnprocessableEntity:
				reason = uint16(code)
				if code == http.StatusUnprocessableEntity {
					log.Print("check optional reading flags against the source grant")
				}
			default:
				return errors.Join(overflow, errors.New("delivery deferred, sample retained"))
			}
		}
		if err = q.Resolve(entry.Key, reason); err != nil {
			return err
		}
		if reason != 0 {
			log.Printf("sample quarantined (code %d)", reason)
		}
	}
	return overflow
}

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

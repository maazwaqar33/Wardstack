// Command agent sends a single, minimal Linux heartbeat. An external timer may
// invoke it every minute. No host identifiers, user records or logs are collected.
package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/secure"
)

func run() error {
	addr, err := secure.Address(os.Getenv("WARDSTACK_CONTROLLER"))
	if err != nil {
		return err
	}
	ca, err := secure.CA(os.Getenv("WARDSTACK_SERVER_CA"))
	if err != nil {
		return err
	}
	cert, err := secure.Certificate(os.Getenv("WARDSTACK_CERT"), os.Getenv("WARDSTACK_KEY"))
	if err != nil {
		return err
	}
	client := http.Client{
		Transport:     &http.Transport{TLSClientConfig: &tls.Config{RootCAs: ca, Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS13}},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Timeout:       6 * time.Second,
	}
	defer client.CloseIdleConnections()
	var id [16]byte
	rand.Read(id[:])
	data, err := json.Marshal(struct {
		ID       string    `json:"event_id"`
		Observed time.Time `json:"observed_at"`
	}{hex.EncodeToString(id[:]), time.Now().UTC().Truncate(time.Microsecond)})
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 22*time.Second)
	defer cancel()
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(time.Second << uint(attempt-1)):
			}
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://"+addr.String()+"/v1/heartbeat", bytes.NewReader(data))
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json")
		res, err := client.Do(req)
		if err != nil {
			continue
		}
		res.Body.Close()
		if res.StatusCode == 204 {
			return nil
		}
		if res.StatusCode != 429 && res.StatusCode < 500 {
			return errors.New("heartbeat rejected")
		}
	}
	return errors.New("heartbeat delivery failed after bounded retries")
}
func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

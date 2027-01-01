// Package checkin delivers bounded one-shot heartbeats for enrolled agents.
package checkin

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"time"
)

func Once(ctx context.Context, client *http.Client, endpoint string) error {
	var id [16]byte
	rand.Read(id[:])
	data, err := json.Marshal(struct {
		ID       string    `json:"event_id"`
		Observed time.Time `json:"observed_at"`
	}{hex.EncodeToString(id[:]), time.Now().UTC().Truncate(time.Microsecond)})
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 22*time.Second)
	defer cancel()
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(time.Second << uint(attempt-1)):
			}
		}
		code := Deliver(ctx, client, endpoint+"/v1/heartbeat", data)
		if code == 204 {
			return nil
		}
		if code != 0 && code != 429 && code < 500 {
			return errors.New("heartbeat rejected")
		}
	}
	return errors.New("heartbeat delivery failed after bounded retries")
}

func Deliver(ctx context.Context, client *http.Client, url string, body []byte) int {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return 0
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return 0
	}
	res.Body.Close()
	return res.StatusCode
}

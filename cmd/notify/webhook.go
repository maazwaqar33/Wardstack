package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"

	"github.com/maazwaqar33/Wardstack/internal/receiver"
)

type webhook struct {
	*receiver.Receiver
}

func loadWebhook() (*webhook, error) {
	addr, ca := os.Getenv("WARDSTACK_WEBHOOK_ADDR"), os.Getenv("WARDSTACK_WEBHOOK_CA")
	cert, key := os.Getenv("WARDSTACK_WEBHOOK_CERT"), os.Getenv("WARDSTACK_WEBHOOK_KEY")
	if addr == "" && ca == "" && cert == "" && key == "" {
		return nil, nil
	}
	if addr == "" || ca == "" || cert == "" || key == "" {
		return nil, errors.New("configure the webhook address, CA, client certificate and private key together")
	}
	client, err := receiver.New(addr, ca, cert, key, "/v1/wardstack/incidents")
	if err != nil {
		return nil, err
	}
	return &webhook{client}, nil
}

// Certificate rotation preserves the delivery key. A destination change
// produces a different binding for the worker to check before a retry.
func (h *webhook) binding(j job) [32]byte {
	return sha256.Sum256([]byte(fmt.Sprintf("%s/%d/%d/%d", h.Endpoint(), j.workspace, j.location, j.id)))
}

func (h *webhook) send(ctx context.Context, j job) error {
	body, err := json.Marshal(struct {
		Type      string `json:"type"`
		Workspace uint64 `json:"workspace,string"`
		Location  uint64 `json:"location,string"`
		Incident  uint64 `json:"incident,string"`
		Priority  int    `json:"priority"`
	}{"incident.review_required", j.workspace, j.location, j.id, j.priority})
	if err != nil {
		return receiver.ErrRejected
	}
	return h.Post(ctx, body, h.binding(j))
}

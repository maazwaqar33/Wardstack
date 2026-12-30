package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/secure"
)

const webhookTimeout = 10 * time.Second

var (
	errWebhookRejected    = errors.New("webhook rejected notification")
	errWebhookUnavailable = errors.New("webhook unavailable")
)

type webhook struct {
	endpoint  string
	transport *http.Transport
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
	address, err := secure.Address(addr)
	if err != nil {
		return nil, errors.New("webhook requires a private or loopback IP and port")
	}
	roots, err := secure.CA(ca)
	if err != nil {
		return nil, errors.New("cannot load webhook CA")
	}
	identity, err := secure.Certificate(cert, key)
	if err != nil {
		return nil, errors.New("cannot load webhook client certificate and private key")
	}

	// An explicit transport bypasses environment proxies. Each attempt gets
	// one new connection to the configured literal address.
	transport := &http.Transport{
		DisableKeepAlives:      true,
		DisableCompression:     true,
		MaxResponseHeaderBytes: 16 << 10,
		DialTLSContext: func(ctx context.Context, network, _ string) (net.Conn, error) {
			// TLS can succeed without the peer requesting a client certificate.
			// In that case close the connection before writing any HTTP data.
			presented := false
			cfg := &tls.Config{
				MinVersion: tls.VersionTLS13,
				ServerName: address.Addr().String(),
				RootCAs:    roots,
				GetClientCertificate: func(info *tls.CertificateRequestInfo) (*tls.Certificate, error) {
					if err := info.SupportsCertificate(&identity); err != nil {
						return nil, err
					}
					presented = true
					return &identity, nil
				},
			}
			dialer := tls.Dialer{NetDialer: &net.Dialer{Timeout: webhookTimeout}, Config: cfg}
			conn, err := dialer.DialContext(ctx, network, address.String())
			if err != nil {
				return nil, errWebhookUnavailable
			}
			if !presented {
				conn.Close()
				return nil, errWebhookUnavailable
			}
			return conn, nil
		},
	}
	return &webhook{endpoint: "https://" + address.String() + "/v1/wardstack/incidents", transport: transport}, nil
}

// Certificate rotation preserves the delivery key. A destination change
// produces a different binding for the worker to check before a retry.
func (h *webhook) binding(j job) [32]byte {
	return sha256.Sum256([]byte(fmt.Sprintf("%s/%d/%d/%d", h.endpoint, j.workspace, j.location, j.id)))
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
		return errWebhookRejected
	}
	ctx, cancel := context.WithTimeout(ctx, webhookTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, h.endpoint, bytes.NewReader(body))
	if err != nil {
		return errWebhookRejected
	}
	key := h.binding(j)
	req.Header.Set("Idempotency-Key", hex.EncodeToString(key[:]))
	req.Header.Set("Content-Type", "application/json")
	// RoundTrip never follows a redirect. Only the response status is used.
	res, err := h.transport.RoundTrip(req)
	if err != nil {
		return errWebhookUnavailable
	}
	res.Body.Close()
	switch code := res.StatusCode; {
	case code >= 200 && code < 300:
		return nil
	case code == http.StatusRequestTimeout || code == http.StatusTooEarly || code == http.StatusTooManyRequests || (code >= 500 && code < 600):
		return errWebhookUnavailable
	default:
		return errWebhookRejected
	}
}

// Package receiver delivers one bounded request to a private mutual TLS endpoint.
package receiver

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/hex"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/secure"
)

const receiverTimeout = 10 * time.Second

var (
	ErrRejected    = errors.New("webhook rejected notification")
	ErrUnavailable = errors.New("webhook unavailable")
)

type Receiver struct {
	endpoint  string
	transport *http.Transport
}

// EndpointURL also lets offline readers reproduce a destination binding
// from a validated address without opening any certificate or key files.
func EndpointURL(address netip.AddrPort, path string) string {
	return "https://" + address.String() + path
}

// New pins one private HTTPS endpoint. Callers supply a fixed path.
func New(addr, ca, cert, key, path string) (*Receiver, error) {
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
			dialer := tls.Dialer{NetDialer: &net.Dialer{Timeout: receiverTimeout}, Config: cfg}
			conn, err := dialer.DialContext(ctx, network, address.String())
			if err != nil {
				return nil, ErrUnavailable
			}
			if !presented {
				conn.Close()
				return nil, ErrUnavailable
			}
			return conn, nil
		},
	}
	return &Receiver{endpoint: EndpointURL(address, path), transport: transport}, nil
}

func (r *Receiver) Endpoint() string { return r.endpoint }

// Post sends one request without following redirects or reading a reply body.
func (r *Receiver) Post(ctx context.Context, body []byte, key [32]byte) error {
	ctx, cancel := context.WithTimeout(ctx, receiverTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.endpoint, bytes.NewReader(body))
	if err != nil {
		return ErrRejected
	}
	req.Header.Set("Idempotency-Key", hex.EncodeToString(key[:]))
	req.Header.Set("Content-Type", "application/json")
	// RoundTrip never follows a redirect. Only the response status is used.
	res, err := r.transport.RoundTrip(req)
	if err != nil {
		return ErrUnavailable
	}
	res.Body.Close()
	switch code := res.StatusCode; {
	case code >= 200 && code < 300:
		return nil
	case code == http.StatusRequestTimeout || code == http.StatusTooEarly || code == http.StatusTooManyRequests || (code >= 500 && code < 600):
		return ErrUnavailable
	default:
		return ErrRejected
	}
}

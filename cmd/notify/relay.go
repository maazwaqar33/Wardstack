package main

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"os"
	"strings"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/secure"
)

type relay struct {
	addr, from, to string
	config         *tls.Config
}

// Use one preapproved mailbox or local distribution list, with no display
// names, address lists or header fields supplied by incident data.
func mailbox(value string) bool {
	if len(value) > 254 || strings.ContainsAny(value, "<>\r\n\t ") || strings.IndexFunc(value, func(r rune) bool { return r < 33 || r > 126 }) >= 0 {
		return false
	}
	parsed, err := mail.ParseAddress(value)
	return err == nil && parsed.Address == value && parsed.Name == ""
}

func loadRelay() (*relay, error) {
	if os.Getenv("WARDSTACK_SMTP_ADDR") == "" && os.Getenv("WARDSTACK_SMTP_CA") == "" &&
		os.Getenv("WARDSTACK_SMTP_FROM") == "" && os.Getenv("WARDSTACK_SMTP_TO") == "" {
		return nil, nil
	}
	address, err := secure.Address(os.Getenv("WARDSTACK_SMTP_ADDR"))
	if err != nil {
		return nil, err
	}
	roots, err := secure.CA(os.Getenv("WARDSTACK_SMTP_CA"))
	if err != nil {
		return nil, err
	}
	from, to := os.Getenv("WARDSTACK_SMTP_FROM"), os.Getenv("WARDSTACK_SMTP_TO")
	if !mailbox(from) || !mailbox(to) {
		return nil, errors.New("configure one sender and one approved recipient")
	}
	return &relay{address.String(), from, to, &tls.Config{RootCAs: roots, ServerName: address.Addr().String(), MinVersion: tls.VersionTLS13}}, nil
}

func (r *relay) message(j job) string {
	suffix := ""
	subject := "needs review"
	if j.recipient == escalation {
		subject = "awaits acknowledgement"
	}
	if j.recipient > 1 {
		suffix = fmt.Sprintf(".r%d", j.recipient)
	}
	return fmt.Sprintf("From: %s\r\nTo: %s\r\nDate: %s\r\n"+
		"Message-ID: <wardstack.%d.%d.%d%s@%s>\r\n"+
		"Subject: Wardstack incident %d %s\r\n\r\n"+
		"Workspace %d, location %d, incident %d, priority %d.\r\n"+
		"Review the evidence in Wardstack.\r\n",
		r.from, r.to, time.Now().UTC().Format(time.RFC1123Z),
		j.workspace, j.location, j.id, suffix, strings.SplitN(r.from, "@", 2)[1],
		j.id, subject, j.workspace, j.location, j.id, j.priority)
}

// A successful end-of-DATA response is the acceptance boundary. A disconnect
// during QUIT must not trigger a second delivery.
func (r *relay) send(ctx context.Context, j job) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	dialer := tls.Dialer{Config: r.config}
	conn, err := dialer.DialContext(ctx, "tcp", r.addr)
	if err != nil {
		return err
	}
	defer conn.Close()
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	defer stop()
	deadline, _ := ctx.Deadline()
	if err = conn.SetDeadline(deadline); err != nil {
		return err
	}
	client, err := smtp.NewClient(conn, r.config.ServerName)
	if err != nil {
		return err
	}
	if err = client.Mail(r.from); err != nil {
		return err
	}
	if err = client.Rcpt(r.to); err != nil {
		return err
	}
	body, err := client.Data()
	if err != nil {
		return err
	}
	if _, err = body.Write([]byte(r.message(j))); err != nil {
		return err
	}
	if err = body.Close(); err != nil {
		return err
	}
	_ = client.Quit()
	return nil
}

func permanent(err error) bool {
	var reply *textproto.Error
	return errors.As(err, &reply) && reply.Code >= 500 && reply.Code < 600
}

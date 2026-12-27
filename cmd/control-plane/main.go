// This listener only accepts enrolled agent certificates. No browser API is exposed.
package main

import (
	"context"
	"crypto/tls"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
	"github.com/maazwaqar33/Wardstack/internal/secure"
	"github.com/maazwaqar33/Wardstack/internal/store"
	"golang.org/x/time/rate"
)

func run() error {
	addr, err := secure.Address(os.Getenv("WARDSTACK_LISTEN"))
	if err != nil {
		return err
	}
	network, err := secure.Network(os.Getenv("WARDSTACK_AGENT_NETWORK"))
	if err != nil {
		return err
	}
	roots, err := secure.CA(os.Getenv("WARDSTACK_AGENT_CA"))
	if err != nil {
		return err
	}
	cert, err := secure.Certificate(os.Getenv("WARDSTACK_CERT"), os.Getenv("WARDSTACK_KEY"))
	if err != nil {
		return err
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	db, err := store.Open(ctx, "wardstack_ingest")
	if err != nil {
		return err
	}
	defer db.Close()
	limit := rate.NewLimiter(100, 200)
	h := heartbeat.Handler{
		Store:  store.Recorder{DB: db},
		Now:    time.Now,
		Permit: func(ip netip.Addr) bool { return network.Contains(ip) && limit.Allow() },
	}
	ln, err := net.Listen("tcp", addr.String())
	if err != nil {
		return err
	}
	defer ln.Close()
	server := http.Server{
		Handler:           h,
		ReadHeaderTimeout: 3 * time.Second,
		ReadTimeout:       5 * time.Second,
		WriteTimeout:      8 * time.Second,
		IdleTimeout:       30 * time.Second,
		MaxHeaderBytes:    8192,
		TLSConfig: &tls.Config{
			MinVersion:   tls.VersionTLS13,
			ClientAuth:   tls.RequireAndVerifyClientCert,
			ClientCAs:    roots,
			Certificates: []tls.Certificate{cert},
		},
	}
	watch, stopWatch := context.WithCancel(ctx)
	done := make(chan struct{})
	defer func() { stopWatch(); <-done }()
	go func() {
		defer close(done)
		ticker := time.NewTicker(10 * time.Second)
		defer ticker.Stop()
		for {
			check, stop := context.WithTimeout(watch, 5*time.Second)
			if err := store.CheckGaps(check, db); err != nil && watch.Err() == nil {
				log.Print("gap check failed, retrying on next interval")
			}
			stop()
			select {
			case <-watch.Done():
				return
			case <-ticker.C:
			}
		}
	}()
	result := make(chan error, 1)
	go func() { result <- server.ServeTLS(ln, "", "") }()
	select {
	case err := <-result:
		return err
	case <-ctx.Done():
		shutdown, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		return server.Shutdown(shutdown)
	}
}
func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

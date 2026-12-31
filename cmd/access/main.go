// Command access serves the owner console and a separate mutual TLS listener for enrollment.
package main

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"strconv"
	"syscall"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/access"
	"github.com/maazwaqar33/Wardstack/internal/secure"
	"github.com/maazwaqar33/Wardstack/internal/store"
)

func writeNew(path string, data []byte) error {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	if _, err = f.Write(data); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

func generate(key bool) error {
	data := make([]byte, 32)
	rand.Read(data)
	if key {
		return writeNew(os.Getenv("WARDSTACK_VAULT_KEY"), data)
	}
	return writeNew(os.Getenv("WARDSTACK_BOOTSTRAP_FILE"), []byte(base64.RawURLEncoding.EncodeToString(data)))
}

func page(dir string) (http.Handler, error) {
	if dir == "" {
		return nil, errors.New("set WARDSTACK_WEB_DIR to the built web directory")
	}
	if _, err := os.Stat(filepath.Join(dir, "access.html")); err != nil {
		return nil, err
	}
	assets := regexp.MustCompile("^/assets/[a-zA-Z0-9_-]+[.](js|css|woff2)$")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		switch {
		case path == "/":
			path = "access.html"
		case path == "/mark.svg" || assets.MatchString(path):
			path = path[1:]
		default:
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, filepath.Join(dir, path))
	}), nil
}

func run() error {
	get := os.Getenv
	initKey := flag.Bool("init-key", false, "create a new encryption key file and exit")
	initSetup := flag.Bool("init-setup", false, "create a private 15-minute setup code file and exit")
	flag.Parse()
	if *initKey || *initSetup {
		return generate(*initKey)
	}
	address, err := secure.Address(get("WARDSTACK_ACCESS_ADDR"))
	if err != nil {
		return err
	}
	enrollment, err := secure.Address(get("WARDSTACK_ENROLL_ADDR"))
	if err != nil {
		return err
	}
	var c access.Config
	if value, ok := os.LookupEnv("WARDSTACK_DELIVERY_FAILURE_MINUTES"); ok {
		c.FailureMinutes, err = strconv.Atoi(value)
		if err != nil || c.FailureMinutes < 1 || strconv.Itoa(c.FailureMinutes) != value {
			return errors.New("WARDSTACK_DELIVERY_FAILURE_MINUTES must be a positive whole number of minutes")
		}
	}
	c.Origin = get("WARDSTACK_ORIGIN")
	c.Network, err = secure.Network(get("WARDSTACK_MANAGEMENT_NETWORK"))
	if err != nil {
		return err
	}
	c.Agents, err = secure.Network(get("WARDSTACK_AGENT_NETWORK"))
	if err != nil {
		return err
	}
	c.Workspace, err = strconv.ParseUint(get("WARDSTACK_WORKSPACE"), 10, 64)
	if err != nil {
		return err
	}
	c.Location, err = strconv.ParseUint(get("WARDSTACK_LOCATION"), 10, 64)
	if err != nil {
		return err
	}
	c.Key, err = secure.ReadSecret(get("WARDSTACK_VAULT_KEY"))
	if err != nil {
		return err
	}
	defer clear(c.Key)
	if path := get("WARDSTACK_BOOTSTRAP_FILE"); path != "" {
		st, err := os.Stat(path)
		if err != nil {
			return err
		}
		c.BootstrapUntil = st.ModTime().Add(15 * time.Minute)
		if st.ModTime().After(time.Now()) {
			return errors.New("invalid setup file timestamp")
		}
		c.Bootstrap, err = secure.Password(path)
		if err != nil {
			return err
		}
	}
	c.Page, err = page(get("WARDSTACK_WEB_DIR"))
	if err != nil {
		return err
	}
	if dir := get("WARDSTACK_ACCOUNT_DIR"); dir != "" {
		info, e := os.Lstat(dir)
		if e != nil || !filepath.IsAbs(dir) || !info.IsDir() || info.Mode().Perm()&0077 != 0 {
			return errors.New("account exports require an absolute, private directory")
		}
		c.AccountFiles, err = os.OpenRoot(dir)
		if err != nil {
			return errors.New("cannot open account export directory")
		}
		defer c.AccountFiles.Close()
	}
	if dir := get("WARDSTACK_STORAGE_DIR"); dir != "" {
		c.StorageFiles, err = store.OpenStorageDir(dir)
		if err != nil {
			return err
		}
		defer c.StorageFiles.Close()
	}
	cert, err := secure.Certificate(get("WARDSTACK_CERT"), get("WARDSTACK_KEY"))
	if err != nil {
		return err
	}
	u, err := url.Parse(c.Origin)
	if err != nil || cert.Leaf == nil || cert.Leaf.VerifyHostname(u.Hostname()) != nil || cert.Leaf.VerifyHostname(enrollment.Addr().String()) != nil {
		return errors.New("certificate must cover management DNS name and enrollment IP")
	}
	roots, err := secure.CA(get("WARDSTACK_AGENT_CA"))
	if err != nil {
		return err
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	c.DB, err = store.Open(ctx, "wardstack_access")
	if err != nil {
		return err
	}
	defer c.DB.Close()
	app, err := access.New(c)
	if err != nil {
		return err
	}
	if err := app.Check(ctx); err != nil {
		return err
	}
	listener, err := net.Listen("tcp", address.String())
	if err != nil {
		return err
	}
	defer listener.Close()
	agents, err := net.Listen("tcp", enrollment.String())
	if err != nil {
		return err
	}
	defer agents.Close()
	server := func(h http.Handler) *http.Server {
		return &http.Server{Handler: h, ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 10 * time.Second,
			WriteTimeout: 12 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192,
			TLSConfig: &tls.Config{MinVersion: tls.VersionTLS13, Certificates: []tls.Certificate{cert}}}
	}
	reviewCtx, stopReviews := context.WithCancel(ctx)
	reviewsDone := make(chan struct{})
	go func() {
		defer close(reviewsDone)
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			if err := app.CaptureReviews(reviewCtx); err != nil && reviewCtx.Err() == nil {
				log.Print("access review capture failed, retrying next minute")
			}
			if err := app.CaptureAccountSnapshots(reviewCtx); err != nil && reviewCtx.Err() == nil {
				log.Print("account snapshot capture failed, retrying next minute")
			}
			select {
			case <-reviewCtx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
	defer func() { stopReviews(); <-reviewsDone }()
	console := server(app)
	entry := server(http.HandlerFunc(app.Enroll))
	entry.TLSConfig.ClientAuth = tls.RequireAndVerifyClientCert
	entry.TLSConfig.ClientCAs = roots
	done := make(chan error, 2)
	go func() { done <- console.ServeTLS(listener, "", "") }()
	go func() { done <- entry.ServeTLS(agents, "", "") }()
	select {
	case <-ctx.Done():
	case err = <-done:
	}
	stop, cancelStop := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancelStop()
	return errors.Join(err, console.Shutdown(stop), entry.Shutdown(stop))
}

func main() {
	if err := run(); err != nil {
		log.Fatal(fmt.Errorf("owner access: %w", err))
	}
}

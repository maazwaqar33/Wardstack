package store

import (
	"context"
	"crypto/tls"
	"database/sql"
	"errors"
	"os"
	"time"

	"github.com/go-sql-driver/mysql"
	"github.com/maazwaqar33/Wardstack/internal/secure"
)

// Open uses a fixed account for each command mode. The credential is never a DSN or CLI flag.
func Open(ctx context.Context, account string) (*sql.DB, error) {
	const readerPasswordEnv = "WARDSTACK_NOTIFY_READER_PASSWORD_FILE"
	passwordEnv := "WARDSTACK_DB_PASSWORD_FILE"
	switch account {
	case "wardstack_notify_reader":
		// Reject a worker environment even if a reader password is also set.
		if _, set := os.LookupEnv(passwordEnv); set {
			return nil, errors.New("notification check requires a separate reader environment")
		}
		passwordEnv = readerPasswordEnv
	case "wardstack_notify":
		// Omitting -check in the supervisor must never start a delivery batch.
		if _, set := os.LookupEnv(readerPasswordEnv); set {
			return nil, errors.New("notification worker cannot use a reader environment")
		}
	case "wardstack_ingest", "wardstack_migrate", "wardstack_reader", "wardstack_access",
		"wardstack_backup", "wardstack_restore", "wardstack_export", "wardstack_retention", "wardstack_detect":
	default:
		return nil, errors.New("unknown database role")
	}
	addr, err := secure.Address(os.Getenv("WARDSTACK_DB_ADDR"))
	if err != nil {
		return nil, err
	}
	roots, err := secure.CA(os.Getenv("WARDSTACK_DB_CA"))
	if err != nil {
		return nil, err
	}
	pw, err := secure.Password(os.Getenv(passwordEnv))
	if err != nil {
		return nil, err
	}
	cfg := mysql.NewConfig()
	cfg.User = account
	cfg.Passwd = pw
	cfg.Net = "tcp"
	cfg.Addr = addr.String()
	cfg.DBName = "wardstack"
	cfg.ParseTime = true
	cfg.TLS = &tls.Config{RootCAs: roots, ServerName: addr.Addr().String(), MinVersion: tls.VersionTLS13}
	cfg.Timeout = 3 * time.Second
	cfg.ReadTimeout = 10 * time.Second
	cfg.WriteTimeout = 5 * time.Second
	connector, err := mysql.NewConnector(cfg)
	if err != nil {
		return nil, errors.New("invalid database configuration")
	}
	db := sql.OpenDB(connector)
	db.SetMaxOpenConns(8)
	db.SetMaxIdleConns(4)
	db.SetConnMaxLifetime(5 * time.Minute)
	var version string
	if err = db.QueryRowContext(ctx, "SELECT VERSION()").Scan(&version); err != nil || len(version) < 4 || version[:4] != "8.4." {
		db.Close()
		return nil, errors.New("verified MySQL 8.4 connection unavailable")
	}
	return db, nil
}

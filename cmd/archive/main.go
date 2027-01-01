// Command archive is an offline operator tool for data lifecycle management.
package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/store"
)

type scope struct {
	Workspace uint64 `json:"workspace,string"`
	Location  uint64 `json:"location,string"`
}

var invalid = errors.New("invalid options, use archive -help")
var failed = errors.New("operation failed, check database access, schema, file permissions and available space")

func main() {
	if err := run(); err != nil {
		// Never forward database errors containing row values or key material.
		var mismatch *reconciliationError
		if errors.As(err, &mismatch) {
			_ = json.NewEncoder(os.Stderr).Encode(mismatch)
			os.Exit(1)
		}
		switch err {
		case invalid, failed, invalidReceipt, digestConflict, storageUnavailable, invalidArchive, unavailable, notEmpty, held, tooLarge, stalePolicy, needVersion, auditDifference:
			fmt.Fprintln(os.Stderr, err)
		default:
			fmt.Fprintln(os.Stderr, failed)
		}
		os.Exit(1)
	}
}

func run() error {
	flag.Usage = func() {
		fmt.Fprintln(os.Stderr, "Usage: archive [options] keygen|recipient|backup|verify|restore|export|preserve|verify-evidence|checkpoint-audit|compare-audit|retention|storage|delivery-review")
		flag.PrintDefaults()
	}
	var s scope
	var source, reference uint64
	for key, dest := range map[string]*uint64{"source": &source, "custody": &reference} {
		flag.Func(key, "positive decimal "+key+" ID for preserve or verify-evidence", func(raw string) error {
			n, err := strconv.ParseUint(raw, 10, 64)
			if err != nil || n == 0 || *dest != 0 || strconv.FormatUint(n, 10) != raw {
				return invalid
			}
			*dest = n
			return nil
		})
	}
	flag.Uint64Var(&s.Workspace, "workspace", 0, "positive workspace ID for export, retention, storage or delivery-review")
	flag.Uint64Var(&s.Location, "location", 0, "positive location ID for export, retention, storage or delivery-review")
	after := flag.Uint64("after", 0, "last incident ID on the previous delivery-review page")
	file := flag.String("file", "", "absolute .age file path in a private directory")
	hash := flag.String("sha256", "", "trusted backup digest for verify or restore, or independent digest for compare-audit")
	var trustedFile string
	flag.Func("receipt", "separately retained receipt for verify, restore or verify-evidence (absolute path)", func(path string) error {
		if trustedFile != "" || path == "" {
			return invalid
		}
		trustedFile = path
		return nil
	})
	kind := flag.String("kind", "", "events or audit for export, database or archive for storage")
	volume := flag.String("volume", "", "absolute local directory on the target filesystem for storage")
	publishReading := flag.Bool("publish", false, "atomically publish a storage reading in WARDSTACK_STORAGE_DIR")
	from := flag.String("from", "", "inclusive RFC3339 export start")
	to := flag.String("to", "", "exclusive RFC3339 export end")
	hold := flag.String("hold", "", "on or off to change a retention hold without deleting")
	apply := flag.Bool("apply", false, "commit a restore or retention action")
	var retention retentionOptions
	flag.Func("set", "preview or save a period as category=days (repeat for different categories)", retention.set)
	flag.Uint64Var(&retention.version, "version", 0, "active policy version from the location preview")
	flag.BoolVar(&retention.remove, "delete", false, "remove one eligible batch with -version and -apply retention")
	flag.Parse()
	if flag.NArg() != 1 {
		return invalid
	}
	action := flag.Arg(0)
	checkpoint := action == "checkpoint-audit" || action == "compare-audit"
	if checkpoint && (*file != "" || trustedFile != "" || (action == "compare-audit") != (*hash != "")) {
		return invalid
	}
	evidence := action == "preserve" || action == "verify-evidence"
	if evidence && (source == 0 || reference == 0 || *hash != "" || (action == "verify-evidence") != (trustedFile != "")) {
		return invalid
	}
	if !evidence && (source != 0 || reference != 0) {
		return invalid
	}
	if action != "retention" && (retention.version != 0 || retention.remove || len(retention.changes) > 0) {
		return invalid
	}
	if action != "storage" && (*volume != "" || *publishReading) {
		return invalid
	}
	if action != "delivery-review" && *after != 0 {
		return invalid
	}
	if checkpoint || evidence || action == "export" || action == "retention" || action == "storage" || action == "delivery-review" {
		if s.Workspace == 0 || s.Location == 0 {
			return invalid
		}
	} else if s != (scope{}) {
		return invalid
	}
	if (*apply && action != "restore" && action != "retention") || (*hold != "" && action != "retention") ||
		((*hash != "" || trustedFile != "") && action != "verify" && action != "restore" && action != "verify-evidence" && action != "compare-audit") ||
		(!checkpoint && !evidence && action != "export" && (*from != "" || *to != "")) || (!evidence && action != "export" && action != "storage" && *kind != "") {
		return invalid
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	ctx, stop := context.WithTimeout(ctx, 15*time.Minute)
	defer stop()
	open := func() (*sql.DB, error) { return store.Open(ctx, "wardstack_"+action) }
	var result any
	var err error
	switch action {
	case "checkpoint-audit", "compare-audit":
		w, e := parseWindow(s, "audit", *from, *to)
		if e != nil || w.To.After(time.Now()) || !validCheckpointDigest(*hash) {
			return invalid
		}
		db, e := store.Open(ctx, "wardstack_export")
		if e != nil {
			return e
		}
		defer db.Close()
		result, err = auditCheckpoint(ctx, db, w, *hash)
	case "preserve", "verify-evidence":
		w, e := parseWindow(s, *kind, *from, *to)
		if e != nil || w.To.After(time.Now()) {
			return invalid
		}
		w.Evidence = &custody{Source: source, Reference: reference}
		if action == "verify-evidence" {
			expected, e := readEvidenceReceipt(trustedFile, *file, w)
			if e != nil {
				return e
			}
			result, err = readBackup(ctx, *file, expected, false, time.Now())
		} else {
			db, e := store.Open(ctx, "wardstack_export")
			if e != nil {
				return e
			}
			defer db.Close()
			result, err = publish(ctx, db, *file, w)
		}
	case "delivery-review":
		if *file != "" {
			return invalid
		}
		result, err = reviewDeliveries(ctx, s, *after)
	case "storage":
		if *file != "" {
			return invalid
		}
		err = measureStorage(s, *kind, *volume, *publishReading)
		if err != nil && err != invalid {
			return storageUnavailable
		}
		return err
	case "keygen", "recipient":
		if *file != "" {
			return invalid
		}
		return identity(action == "keygen")
	case "verify", "restore":
		if action == "restore" && !*apply {
			return invalid
		}
		started := time.Now()
		expected := receipt{SHA256: *hash}
		if trustedFile != "" {
			expected, err = readReceipt(trustedFile, *file)
			if err != nil {
				return err
			}
			if *hash != "" && *hash != expected.SHA256 {
				return digestConflict
			}
		}
		result, err = readBackup(ctx, *file, expected, action == "restore", started)
	case "backup", "export":
		var w window
		if action == "export" {
			w, err = parseWindow(s, *kind, *from, *to)
			if err != nil {
				return err
			}
		}
		db, e := open()
		if e != nil {
			return e
		}
		defer db.Close()
		result, err = publish(ctx, db, *file, w)
	case "retention":
		retention.apply, retention.hold = *apply, *hold
		if err = retention.validate(); err != nil {
			return err
		}
		if *file != "" {
			return invalid
		}
		db, e := open()
		if e != nil {
			return e
		}
		defer db.Close()
		result, err = retain(ctx, db, s, retention)
	default:
		return invalid
	}
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(result)
}

func audit(ctx context.Context, tx *sql.Tx, s scope, op string) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO access_audit(occurred_at,operation,workspace_id,location_id)
 VALUES(UTC_TIMESTAMP(6),?,?,?)`, op, s.Workspace, s.Location)
	return err
}

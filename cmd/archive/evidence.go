package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"io"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/events"
)

// References point to the external custody register. Never accept case
// narratives, arbitrary paths or personal identifiers as part of the record.
type custody struct {
	Source    uint64 `json:"source,string"`
	Reference uint64 `json:"custody,string"`
}
type evidenceRecord struct {
	Window window `json:"window"`
	Audit  uint64 `json:"audit,string"`
}

// The original receipt is produced by this build. Re-encoding it checks
// exact field names, order, counts and types, including duplicate fields.
func canonical(raw []byte, value any) bool {
	encoded, err := json.Marshal(value)
	return err == nil && bytes.Equal(encoded, raw)
}

func readEvidenceReceipt(path, archive string, w window) (receipt, error) {
	var empty receipt
	raw, err := receiptBytes(path, archive)
	if err != nil {
		return empty, err
	}
	raw = bytes.TrimSuffix(raw, []byte("\n"))
	var r receipt
	if json.Unmarshal(raw, &r) != nil || !canonical(raw, r) || r.Evidence == nil || r.Evidence.Audit == 0 ||
		r.Verification != "" || r.Timing != nil || r.Recovery != nil || r.Expired != nil || len(r.Counts) != 1 {
		return empty, invalidReceipt
	}
	count, ok := r.Counts[w.Kind]
	digest, err := hex.DecodeString(r.SHA256)
	if !ok || count < 0 || count > 100000 || err != nil || len(digest) != 32 || hex.EncodeToString(digest) != r.SHA256 {
		return empty, invalidReceipt
	}
	header := r.Evidence.Window
	if header.scope != w.scope || header.Kind != w.Kind || !header.From.Equal(w.From) || !header.To.Equal(w.To) ||
		header.Evidence == nil || w.Evidence == nil || *header.Evidence != *w.Evidence {
		return empty, invalidReceipt
	}
	return r, nil
}

// Only the receipt and aggregate counts leave the verifier. Consume the
// authenticated stream to EOF, even for an empty export.
func verifyEvidence(ctx context.Context, plain io.Reader, expected receipt) error {
	manifest := expected.Evidence
	w := manifest.Window
	scanner := bufio.NewScanner(plain)
	scanner.Buffer(make([]byte, 2048), 4096)
	if !scanner.Scan() || !canonical(scanner.Bytes(), w) {
		return invalidArchive
	}
	var last time.Time
	for i := int64(0); i < expected.Counts[w.Kind]; i++ {
		if ctx.Err() != nil || !scanner.Scan() {
			return invalidArchive
		}
		var row exportRow
		if json.Unmarshal(scanner.Bytes(), &row) != nil || !canonical(scanner.Bytes(), row) ||
			row.Source == nil || *row.Source != w.Evidence.Source || row.At.Before(w.From) || !row.At.Before(w.To) || row.At.Before(last) {
			return invalidArchive
		}
		if w.Kind == "audit" {
			if row.Observed != nil || row.Operation == "" || events.AuditOperation(row.Operation) != row.Operation {
				return invalidArchive
			}
		} else if row.Observed == nil || row.Operation != "" {
			return invalidArchive
		}
		last = row.At
	}
	if !scanner.Scan() || !canonical(scanner.Bytes(), manifest) || scanner.Scan() || scanner.Err() != nil || ctx.Err() != nil {
		return invalidArchive
	}
	return nil
}

package main

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
)

const receiptLimit = 16 << 10

var invalidReceipt = errors.New("expected the original matching receipt in a separate private directory")
var digestConflict = errors.New("the supplied digest disagrees with the backup receipt")

// Only report names from the local schema and bounded counts. Never echo
// input keys, file paths, row contents or database errors.
type countDifference struct {
	Expected int64 `json:"expected"`
	Actual   int64 `json:"actual"`
}

type reconciliationError struct {
	Stage       string                     `json:"stage"`
	Missing     []string                   `json:"missing,omitempty"`
	Differences map[string]countDifference `json:"differences,omitempty"`
}

func (e *reconciliationError) Error() string { return "archive reconciliation failed" }

func compareRows(stage string, expected, actual map[string]int64) error {
	problem := &reconciliationError{Stage: stage, Differences: make(map[string]countDifference)}
	for _, s := range sections {
		want, present := expected[s.table]
		got, found := actual[s.table]
		if !present || !found {
			problem.Missing = append(problem.Missing, s.table)
		} else if got != want {
			problem.Differences[s.table] = countDifference{Expected: want, Actual: got}
		}
	}
	if len(problem.Missing) > 0 || len(problem.Differences) > 0 {
		return problem
	}
	return nil
}

// Load exactly one operator-selected receipt. Directory separation reduces
// accidental substitution but independent custody remains an operator duty.
func readReceipt(path, archive string) (receipt, error) {
	raw, err := receiptBytes(path, archive)
	if err != nil {
		return receipt{}, err
	}
	return parseReceipt(raw)
}

func receiptBytes(path, archive string) ([]byte, error) {
	var empty []byte
	if !privateDir(path) || !privateDir(archive) {
		return empty, invalidReceipt
	}
	parent, err := os.Stat(filepath.Dir(archive))
	if err != nil {
		return empty, invalidReceipt
	}
	dir, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return empty, invalidReceipt
	}
	defer dir.Close()
	info, err := dir.Stat(".")
	if err != nil || info.Mode().Perm() != 0700 || os.SameFile(parent, info) {
		return empty, invalidReceipt
	}
	name := filepath.Base(path)
	before, err := dir.Lstat(name)
	if err != nil || !before.Mode().IsRegular() || before.Size() < 1 || before.Size() > receiptLimit {
		return empty, invalidReceipt
	}
	file, err := dir.Open(name)
	if err != nil {
		return empty, invalidReceipt
	}
	defer file.Close()
	st, err := file.Stat()
	if err != nil || !os.SameFile(before, st) || (st.Mode().Perm() != 0600 && st.Mode().Perm() != 0400) {
		return empty, invalidReceipt
	}
	raw, err := io.ReadAll(io.LimitReader(file, receiptLimit+1))
	if err != nil || len(raw) > receiptLimit || int64(len(raw)) != st.Size() {
		return empty, invalidReceipt
	}
	return raw, nil
}

// Read keys explicitly. Ordinary struct decoding accepts repeated keys,
// case aliases and null numeric fields, which would hide ambiguous receipts.
func object(dec *json.Decoder, field func(string) bool) bool {
	token, err := dec.Token()
	if err != nil || token != json.Delim('{') {
		return false
	}
	seen := map[string]bool{}
	for dec.More() {
		token, err = dec.Token()
		name, ok := token.(string)
		if err != nil || !ok || seen[name] || !field(name) {
			return false
		}
		seen[name] = true
	}
	token, err = dec.Token()
	return err == nil && token == json.Delim('}')
}

// Apply the same strict count rules to the separately retained receipt and
// the final record of the decrypted backup, including empty sections.
func decodeCounts(dec *json.Decoder) (map[string]int64, bool) {
	allowed := make(map[string]bool, len(sections))
	for _, s := range sections {
		allowed[s.table] = true
	}
	left := int64(rowLimit)
	counts := make(map[string]int64, len(sections))
	valid := object(dec, func(table string) bool {
		if !allowed[table] {
			return false
		}
		t, err := dec.Token()
		number, ok := t.(json.Number)
		if err != nil || !ok {
			return false
		}
		n, err := number.Int64()
		if err != nil || n < 0 || n > left || number == "-0" {
			return false
		}
		counts[table] = n
		left -= n
		return true
	})
	return counts, valid
}

func parseReceipt(raw []byte) (receipt, error) {
	var r receipt
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	valid := object(dec, func(name string) bool {
		switch name {
		case "sha256":
			if dec.Decode(&r.SHA256) != nil || len(r.SHA256) != 64 || r.SHA256 != strings.ToLower(r.SHA256) {
				return false
			}
			_, err := hex.DecodeString(r.SHA256)
			return err == nil
		case "rows":
			var ok bool
			r.Counts, ok = decodeCounts(dec)
			return ok
		default:
			return false
		}
	})
	if _, err := dec.Token(); !valid || err != io.EOF || r.SHA256 == "" || r.Counts == nil {
		return receipt{}, invalidReceipt
	}
	if len(r.Counts) != len(sections) {
		missing := &reconciliationError{Stage: "receipt"}
		for _, s := range sections {
			if _, ok := r.Counts[s.table]; !ok {
				missing.Missing = append(missing.Missing, s.table)
			}
		}
		return receipt{}, missing
	}
	return r, nil
}

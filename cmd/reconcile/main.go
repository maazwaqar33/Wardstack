// Command reconcile compares approved anonymous queue and receipt manifests.
// It cannot read agent storage, acknowledge a sample or initiate delivery.
package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
)

const maxBytes = 8 << 20
const maxItems = 50000

var invalid = errors.New("invalid reconciliation manifest")

type stream struct {
	Location   uint64 `json:"location,string"`
	Source     uint64 `json:"source,string"`
	Generation uint64 `json:"generation,string"`
}
type summary struct {
	RecoveryPoint *objective `json:"recovery_point,omitempty"`
	stream
	First             uint64  `json:"first,string"`
	Expected          int     `json:"expected"`
	Refused           uint64  `json:"refused,string"`
	Acknowledged      int     `json:"acknowledged"`
	Pending           int     `json:"pending"`
	Quarantined       int     `json:"quarantined"`
	Missing           int     `json:"missing"`
	Conflicts         int     `json:"conflicts"`
	Unconfirmed       int     `json:"receipt_still_pending"`
	DuplicateReceipts int     `json:"duplicate_receipts"`
	Contiguous        int     `json:"contiguous_acknowledgments"`
	FirstGap          *uint64 `json:"first_gap,omitempty,string"`
}
type report struct {
	RecoveryTime *objective `json:"recovery_time,omitempty"`
	Workspace    uint64     `json:"workspace,string"`
	Window       uint64     `json:"window,string"`
	Streams      []summary  `json:"streams"`
	Review       bool       `json:"review_required"`
}
type item struct {
	observed           uint64
	alias              uint64
	state              string
	received, conflict bool
	duplicates         int
}
type batch struct {
	summary
	items []item
}

// One alias identifies the same event and revision across both manifests.
// A repeated receipt may be a retry. A changed alias or an alias reused at a
// different sequence is conflicting evidence, even across queue rotations.
func (b *batch) observe(aliases map[uint64]*item, kind string, seq, alias uint64) error {
	if seq < b.First || seq-b.First >= uint64(b.Expected) || alias == 0 {
		return invalid
	}
	it := &b.items[seq-b.First]
	if other := aliases[alias]; other != nil && other != it {
		other.conflict = true
		it.conflict = true
	} else {
		aliases[alias] = it
	}
	if it.alias != 0 && it.alias != alias {
		it.conflict = true
	} else {
		it.alias = alias
	}
	switch kind {
	case "receipt":
		if it.received {
			it.duplicates++
		}
		it.received = true
	case "pending", "quarantined", "sent":
		if it.state != "" {
			it.conflict = true
		}
		it.state = kind
	default:
		return invalid
	}
	return nil
}

func (b *batch) finish() summary {
	for i, it := range b.items {
		if !it.conflict {
			b.DuplicateReceipts += it.duplicates
		}
		switch {
		case it.conflict || it.received && it.state == "quarantined":
			b.Conflicts++
		case it.state == "sent" && it.received:
			b.Acknowledged++
			if b.FirstGap == nil {
				b.Contiguous++
			}
			continue
		case it.state == "pending" && it.received:
			b.Unconfirmed++
		case it.state == "pending":
			b.Pending++
		case it.state == "quarantined":
			b.Quarantined++
		default:
			b.Missing++
		}
		if b.FirstGap == nil {
			seq := b.First + uint64(i)
			b.FirstGap = &seq
		}
	}
	return b.summary
}

func decimal(raw string) (uint64, error) {
	n, err := strconv.ParseUint(raw, 10, 64)
	if err != nil || strconv.FormatUint(n, 10) != raw {
		return 0, invalid
	}
	return n, nil
}
func reconcile(input io.Reader) (report, error) {
	var out report
	limited := &io.LimitedReader{R: input, N: maxBytes + 1}
	scanner := bufio.NewScanner(limited)
	scanner.Buffer(make([]byte, 512), 512)
	if !scanner.Scan() {
		return out, invalid
	}
	header := strings.Split(scanner.Text(), ",")
	var exercise *drill
	if len(header) == 9 && header[0] == "WQR2" {
		var err error
		exercise, err = readDrill(header[4:])
		if err != nil {
			return report{}, invalid
		}
		out.RecoveryTime = compare(exercise.rto, exercise.interrupted, exercise.reopened, exercise.trusted)
		out.Review = out.RecoveryTime.Result != "within_target"
	} else if len(header) != 4 || header[0] != "WQR1" {
		return out, invalid
	}
	out.Workspace, _ = decimal(header[1])
	out.Window, _ = decimal(header[2])
	declared, _ := decimal(header[3])
	if out.Workspace == 0 || out.Window == 0 || declared == 0 || declared > 256 {
		return out, invalid
	}
	batches := map[stream]*batch{}
	ordered := []*batch{}
	aliases := map[uint64]*item{}
	total, rows := 0, 0
	for scanner.Scan() {
		rows++
		f := strings.Split(scanner.Text(), ",")
		if rows > 150256 || len(f) < 8 || len(f) > 9 {
			return report{}, invalid
		}
		var n [8]uint64
		for i, field := range f[1:] {
			v, err := decimal(field)
			if err != nil {
				return report{}, invalid
			}
			n[i] = v
		}
		if n[0] != out.Workspace || n[1] != out.Window || n[2] == 0 || n[3] == 0 || n[4] == 0 {
			return report{}, invalid
		}
		key := stream{n[2], n[3], n[4]}
		b := batches[key]
		if f[0] == "queue" {
			if len(f) != 9 || b != nil || uint64(len(ordered)) >= declared || n[5] == 0 || (n[6] == 0 && n[7] == 0) || n[6] > uint64(maxItems-total) || (n[6] > 0 && n[5] > ^uint64(0)-(n[6]-1)) {
				return report{}, invalid
			}
			size := int(n[6])
			b = &batch{summary: summary{stream: key, First: n[5], Expected: size, Refused: n[7]}, items: make([]item, size)}
			batches[key] = b
			ordered = append(ordered, b)
			total += size
		} else {
			withTime := exercise != nil && f[0] != "receipt"
			if b == nil || (len(f) == 9) != withTime || b.observe(aliases, f[0], n[5], n[6]) != nil {
				return report{}, invalid
			}
			if withTime {
				b.items[n[5]-b.First].observed = n[7]
			}
		}
	}
	if scanner.Err() != nil || limited.N == 0 || uint64(len(ordered)) != declared {
		return report{}, invalid
	}
	for _, b := range ordered {
		s := b.finish()
		if exercise != nil {
			s.RecoveryPoint = exercise.recoveryPoint(b)
			out.Review = out.Review || s.RecoveryPoint.Result != "within_target"
		}
		out.Streams = append(out.Streams, s)
		out.Review = out.Review || s.Acknowledged != s.Expected || s.Refused != 0 || s.DuplicateReceipts != 0
	}
	return out, nil
}
func main() {
	if len(os.Args) != 1 {
		fmt.Fprintln(os.Stderr, "read a WQR1 or WQR2 manifest from standard input")
		os.Exit(2)
	}
	result, err := reconcile(os.Stdin)
	if err != nil {
		fmt.Fprintln(os.Stderr, "reconciliation input rejected")
		os.Exit(1)
	}
	if json.NewEncoder(os.Stdout).Encode(result) != nil {
		os.Exit(1)
	}
}

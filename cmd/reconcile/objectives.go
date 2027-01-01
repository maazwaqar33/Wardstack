package main

import "time"

// WQR2 covers a pre-interruption sequence range only. Delivery can be late.
// Report independent targets and preserve unknown values when clock or
// continuity evidence cannot support the calculation.
type drill struct {
	interrupted, reopened, rto, rpo uint64
	trusted                         bool
}

type objective struct {
	Target   uint64  `json:"target_seconds"`
	Observed *uint64 `json:"observed_seconds"`
	Result   string  `json:"result"`
}

func readDrill(raw []string) (*drill, error) {
	if len(raw) != 5 {
		return nil, invalid
	}
	var values [5]uint64
	for i, v := range raw {
		n, err := decimal(v)
		if err != nil {
			return nil, invalid
		}
		values[i] = n
	}
	d := &drill{values[0], values[1], values[2], values[3], values[4] == 1}
	now := uint64(time.Now().Unix())
	if d.interrupted < 946684800 || d.interrupted > now || d.reopened > now || values[4] > 1 {
		return nil, invalid
	}
	return d, nil
}

func compare(target, start, end uint64, known bool) *objective {
	out := &objective{Target: target, Result: "unknown"}
	if !known || start == 0 || end < start {
		return out
	}
	elapsed := end - start
	out.Observed = &elapsed
	out.Result = "within_target"
	if elapsed > target {
		out.Result = "over_target"
	}
	return out
}

func (d *drill) recoveryPoint(b *batch) *objective {
	var last uint64
	known := d.trusted && b.Refused == 0 && b.Contiguous > 0
	for _, record := range b.items[:b.Contiguous] {
		if record.observed < 946684800 || record.observed < last || record.observed > d.interrupted {
			known = false
			break
		}
		last = record.observed
	}
	return compare(d.rpo, last, d.interrupted, known)
}

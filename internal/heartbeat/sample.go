package heartbeat

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"runtime"
	"time"
)

// Sample is the complete v1 wire allowlist. An empty architecture and zero
// CPUs mean CPU inventory was disabled. No machine names or raw input are sent.
type Sample struct {
	Capacity
	ID       string    `json:"event_id"`
	Observed time.Time `json:"observed_at"`
	Arch     string    `json:"linux_arch"`
	CPUs     uint16    `json:"logical_cpus"`
	Queued   uint32    `json:"pending"`
	Rejected uint64    `json:"quarantined"`
	Refused  uint64    `json:"refused"`
}

const ReplayWindow = 7 * 24 * time.Hour

const (
	AllowCPU uint8 = 1 << iota
	AllowMemory
	AllowSpool
	AllReadings = AllowCPU | AllowMemory | AllowSpool
)

// Heartbeats and delivery counters are always part of the source grant.
func (s *Sample) Permitted(mask uint8) bool {
	if s == nil {
		return true
	}
	return (mask&AllowCPU != 0 || (s.Arch == "" && s.CPUs == 0)) &&
		(mask&AllowMemory != 0 || (s.MemoryTotal == nil && s.MemoryAvailable == nil)) &&
		(mask&AllowSpool != 0 || (s.SpoolTotal == nil && s.SpoolAvailable == nil))
}

var errClockAhead = errors.New("sample temporarily ahead of controller clock")

func Collect(inventory Collection, queued uint32, rejected, refused uint64) ([]byte, error) {
	var id [16]byte
	rand.Read(id[:])
	s := Sample{Capacity: inventory.capacity(), ID: hex.EncodeToString(id[:]), Observed: time.Now().UTC().Truncate(time.Microsecond), Queued: queued, Rejected: rejected, Refused: refused}
	if inventory.CPU {
		if runtime.GOOS != "linux" || runtime.NumCPU() > 65535 {
			return nil, errors.New("unsupported inventory platform")
		}
		s.Arch = runtime.GOARCH
		s.CPUs = uint16(runtime.NumCPU())
	}
	return json.Marshal(s)
}

func parseSample(r io.Reader, now time.Time) (Event, error) {
	var event Event
	var s Sample
	fields := map[string]any{"event_id": &s.ID, "observed_at": &s.Observed, "linux_arch": &s.Arch, "logical_cpus": &s.CPUs, "pending": &s.Queued, "quarantined": &s.Rejected, "refused": &s.Refused}
	optional := map[string]any{"memory_total_mib": &s.MemoryTotal, "memory_available_mib": &s.MemoryAvailable, "spool_total_mib": &s.SpoolTotal, "spool_available_mib": &s.SpoolAvailable}
	invalid := errors.New("invalid sample")
	d := json.NewDecoder(r)
	start, err := d.Token()
	if err != nil || start != json.Delim('{') {
		return event, invalid
	}
	for d.More() {
		token, err := d.Token()
		name, ok := token.(string)
		target := fields[name]
		if target == nil {
			target = optional[name]
		}
		if err != nil || !ok || target == nil {
			return event, invalid
		}
		var raw json.RawMessage
		if d.Decode(&raw) != nil || string(raw) == "null" || json.Unmarshal(raw, target) != nil {
			return event, invalid
		}
		delete(fields, name)
		delete(optional, name)
	}
	end, err := d.Token()
	if err != nil || end != json.Delim('}') || len(fields) != 0 || !s.Valid() || d.Decode(new(any)) != io.EOF {
		return event, invalid
	}
	switch s.Arch {
	case "":
		if s.CPUs != 0 {
			return event, invalid
		}
	case "386", "amd64", "arm", "arm64", "loong64", "mips", "mipsle", "mips64", "mips64le", "ppc64", "ppc64le", "riscv64", "s390x":
		if s.CPUs == 0 {
			return event, invalid
		}
	default:
		return event, invalid
	}
	if len(s.ID) != 32 {
		return event, invalid
	}
	if _, err = hex.Decode(event.ID[:], []byte(s.ID)); err != nil || event.ID == [16]byte{} {
		return event, invalid
	}
	event.Observed = s.Observed.UTC().Truncate(time.Microsecond)
	if event.Observed.Before(now.Add(-ReplayWindow)) || event.Observed.After(now.Add(30*time.Second)) {
		return event, invalid
	}
	// Clock corrections can briefly put a valid sample outside the acceptance
	// window. Leave it in the durable queue without storing future evidence.
	if event.Observed.After(now.Add(5 * time.Second)) {
		return event, errClockAhead
	}
	event.Sample = &s
	return event, nil
}

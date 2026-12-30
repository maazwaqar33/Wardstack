package heartbeat

import (
	"bufio"
	"io"
	"os"
	"strconv"
	"strings"
)

// Collection is opt-in per resource. An empty directory disables the volume reading.
type Collection struct {
	CPU      bool
	Memory   bool
	SpoolDir string
}

// Nullable values distinguish a missing measurement from zero available space.
type Capacity struct {
	MemoryTotal     *uint64 `json:"memory_total_mib,omitempty"`
	MemoryAvailable *uint64 `json:"memory_available_mib,omitempty"`
	SpoolTotal      *uint64 `json:"spool_total_mib,omitempty"`
	SpoolAvailable  *uint64 `json:"spool_available_mib,omitempty"`
}

const maxMiB = 1<<44 - 1

func validPair(total, available *uint64) bool {
	return total == nil && available == nil || total != nil && available != nil && *total > 0 && *total <= maxMiB && *available <= *total
}

func (c Capacity) Valid() bool {
	return validPair(c.MemoryTotal, c.MemoryAvailable) && validPair(c.SpoolTotal, c.SpoolAvailable)
}

// VolumeMiB measures the filesystem containing an explicitly selected directory.
// Unsupported platforms and incomplete readings return nil for both values.
func VolumeMiB(dir string) (*uint64, *uint64) { return volume(dir) }

func (o Collection) capacity() Capacity {
	var c Capacity
	if o.Memory {
		if f, err := os.Open("/proc/meminfo"); err == nil {
			c.MemoryTotal, c.MemoryAvailable = readMemory(f)
			f.Close()
		}
	}
	if o.SpoolDir != "" {
		c.SpoolTotal, c.SpoolAvailable = volume(o.SpoolDir)
	}
	return c
}

func readMemory(r io.Reader) (*uint64, *uint64) {
	var total, available *uint64
	lines := bufio.NewScanner(io.LimitReader(r, 16<<10))
	for lines.Scan() {
		fields := strings.Fields(lines.Text())
		if len(fields) == 0 || fields[0] != "MemTotal:" && fields[0] != "MemAvailable:" {
			continue
		}
		if len(fields) != 3 || fields[2] != "kB" {
			return nil, nil
		}
		value, err := strconv.ParseUint(fields[1], 10, 64)
		if err != nil {
			return nil, nil
		}
		if fields[0] == "MemTotal:" {
			total = &value
		} else {
			available = &value
		}
		if total != nil && available != nil {
			if *available > *total {
				return nil, nil
			}
			*total /= 1024
			*available /= 1024
			if validPair(total, available) {
				return total, available
			}
			return nil, nil
		}
	}
	return nil, nil
}

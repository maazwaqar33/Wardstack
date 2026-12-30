package access

import (
	"crypto/sha256"
	"io"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"
)

const accountFileLimit = 1 << 20

var accountReadFlags = os.O_RDONLY

// Aliases exist only while comparing the two approved WSA1 exports.
type accountFields struct {
	kind, status, admin, keys, groups string
}
type accountExport struct {
	at      time.Time
	partial bool
	digest  []byte
	rows    map[string]accountFields
}

func accountAlias(value string) bool {
	id, err := strconv.ParseUint(value, 10, 64)
	return err == nil && id > 0 && strconv.FormatUint(id, 10) == value
}

func parseAccounts(raw []byte, workspace, location, source uint64) (accountExport, error) {
	var file accountExport
	if len(raw) == 0 || len(raw) > accountFileLimit {
		return file, denied
	}
	text := strings.TrimSuffix(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n")
	if strings.Count(text, "\n") > 5000 {
		return file, denied
	}
	lines := strings.Split(text, "\n")
	header := strings.SplitN(lines[0], ",", 8)
	if len(header) != 7 || header[0] != "WSA1" || header[1] != strconv.FormatUint(workspace, 10) ||
		header[2] != strconv.FormatUint(location, 10) || header[3] != strconv.FormatUint(source, 10) ||
		(header[5] != "complete" && header[5] != "partial") || header[6] != strconv.Itoa(len(lines)-1) {
		return file, denied
	}
	const layout = "2006-01-02T15:04:05Z"
	at, err := time.Parse(layout, header[4])
	if err != nil || at.Year() < 2000 || at.Year() > 2099 || at.Format(layout) != header[4] {
		return file, denied
	}
	hash := sha256.Sum256(raw)
	file = accountExport{at, header[5] == "partial", hash[:], make(map[string]accountFields, len(lines)-1)}
	for _, line := range lines[1:] {
		f := strings.SplitN(line, ",", 7)
		if len(f) != 6 || !accountAlias(f[0]) || !slices.Contains([]string{"person", "service"}, f[1]) ||
			!slices.Contains([]string{"enabled", "locked", "unknown"}, f[2]) || !slices.Contains([]string{"yes", "no", "unknown"}, f[3]) {
			return file, denied
		}
		if _, duplicate := file.rows[f[0]]; duplicate {
			return file, denied
		}
		n, err := strconv.Atoi(f[4])
		if err != nil || n < 0 || n > 9999 || strconv.Itoa(n) != f[4] {
			return file, denied
		}
		if f[5] != "-" {
			groups := strings.SplitN(f[5], "|", 65)
			if len(groups) > 64 {
				return file, denied
			}
			slices.Sort(groups)
			for i, g := range groups {
				if !accountAlias(g) || (i > 0 && g == groups[i-1]) {
					return file, denied
				}
			}
			f[5] = strings.Join(groups, "|")
		}
		file.rows[f[0]] = accountFields{f[1], f[2], f[3], f[4], f[5]}
	}
	return file, nil
}

func (s *Server) readAccounts(source uint64, previous bool) (accountExport, error) {
	var empty accountExport
	name := strconv.FormatUint(source, 10)
	if previous {
		name += ".previous"
	}
	name += ".wsa"
	root := s.accountFiles
	dir, err := root.Stat(".")
	if err != nil || dir.Mode().Perm()&0077 != 0 {
		return empty, denied
	}
	st, err := root.Lstat(name)
	if err != nil {
		return empty, err
	}
	if !st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0 || st.Size() > accountFileLimit {
		return empty, denied
	}
	f, err := root.OpenFile(name, accountReadFlags, 0)
	if err != nil {
		return empty, err
	}
	defer f.Close()
	actual, err := f.Stat()
	if err != nil || !os.SameFile(st, actual) || !actual.Mode().IsRegular() || actual.Mode().Perm()&0077 != 0 {
		return empty, denied
	}
	raw, err := io.ReadAll(io.LimitReader(f, accountFileLimit+1))
	defer clear(raw)
	if err != nil || int64(len(raw)) != actual.Size() {
		return empty, denied
	}
	return parseAccounts(raw, s.workspace, s.location, source)
}

// Count confirmed differences only. A row missing from a partial export
// cannot establish an addition, removal or new administrator.
func accountChanges(a, b accountExport) (changes, elevations int) {
	for id, current := range b.rows {
		old, ok := a.rows[id]
		if !ok && a.partial {
			continue
		}
		if !ok || old != current {
			changes++
		}
		if current.admin == "yes" && (!ok || old.admin == "no") {
			elevations++
		}
	}
	if !b.partial {
		for id := range a.rows {
			if _, ok := b.rows[id]; !ok {
				changes++
			}
		}
	}
	return
}

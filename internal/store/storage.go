package store

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
)

// Capacity reports contain no filesystem names, hostnames or credentials.
type VolumeReading struct {
	Workspace, Location uint64
	Kind                string
	Observed            int64
	Total, Available    uint64
}

func (v VolumeReading) Line() string {
	return fmt.Sprintf("WSS1 %d %d %s %d %d %d\n", v.Workspace, v.Location, v.Kind, v.Observed, v.Total, v.Available)
}

func ParseVolume(line string, workspace, location uint64, kind string, now time.Time) (VolumeReading, bool) {
	var v VolumeReading
	_, err := fmt.Sscanf(line, "WSS1 %d %d %s %d %d %d", &v.Workspace, &v.Location, &v.Kind, &v.Observed, &v.Total, &v.Available)
	// Exact round trip rejects alternate encodings, extra fields and additional records.
	valid := err == nil && v.Line() == line && v.Workspace == workspace && v.Location == location && v.Kind == kind &&
		v.Observed > 0 && v.Observed <= now.Unix() && (heartbeat.Capacity{SpoolTotal: &v.Total, SpoolAvailable: &v.Available}).Valid()
	return v, valid
}

func OpenStorageDir(dir string) (*os.Root, error) {
	invalid := errors.New("storage readings require an absolute private directory with mode 0700")
	if !filepath.IsAbs(dir) || filepath.Clean(dir) != dir {
		return nil, invalid
	}
	before, err := os.Lstat(dir)
	if err != nil || !before.IsDir() || before.Mode().Perm() != 0700 {
		return nil, invalid
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, invalid
	}
	actual, err := root.Stat(".")
	if err != nil || !os.SameFile(before, actual) || actual.Mode().Perm() != 0700 {
		root.Close()
		return nil, invalid
	}
	return root, nil
}

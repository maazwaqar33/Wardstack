package main

import (
	"crypto/rand"
	"errors"
	"io"
	"os"
	"path/filepath"
	"time"

	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
	"github.com/maazwaqar33/Wardstack/internal/store"
)

var storageUnavailable = errors.New("cannot report storage, check the local Linux volume and output directory permissions")

// Run beside the selected filesystem. No database connection, archive key,
// mount discovery or access to the contents of the target directory is needed.
func measureStorage(s scope, kind, dir string, publish bool) error {
	if (kind != "database" && kind != "archive") || !filepath.IsAbs(dir) || filepath.Clean(dir) != dir {
		return invalid
	}
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() {
		return invalid
	}
	total, available := heartbeat.VolumeMiB(dir)
	if total == nil || available == nil {
		return failed
	}
	v := store.VolumeReading{Workspace: s.Workspace, Location: s.Location, Kind: kind, Observed: time.Now().Unix(), Total: *total, Available: *available}
	if !publish {
		_, err = io.WriteString(os.Stdout, v.Line())
		return err
	}
	root, err := store.OpenStorageDir(os.Getenv("WARDSTACK_STORAGE_DIR"))
	if err != nil {
		return err
	}
	defer root.Close()
	name := kind + ".wss"
	if st, err := root.Lstat(name); err == nil {
		if !st.Mode().IsRegular() || st.Mode().Perm() != 0600 {
			return invalid
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	tmp := "." + rand.Text() + ".wss"
	f, err := root.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer root.Remove(tmp)
	_, err = f.WriteString(v.Line())
	if err = errors.Join(err, f.Sync(), f.Close()); err != nil {
		return err
	}
	return root.Rename(tmp, name)
}

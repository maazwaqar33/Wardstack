package heartbeat

import "syscall"

// Measure only the configured queue filesystem, without enumerating mounts.
func volume(dir string) (*uint64, *uint64) {
	var fs syscall.Statfs_t
	if syscall.Statfs(dir, &fs) != nil || fs.Bsize <= 0 {
		return nil, nil
	}
	size := uint64(fs.Bsize)
	blocks, free := uint64(fs.Blocks), uint64(fs.Bavail)
	if free > blocks || blocks > ^uint64(0)/size {
		return nil, nil
	}
	total, available := blocks*size>>20, free*size>>20
	if !validPair(&total, &available) {
		return nil, nil
	}
	return &total, &available
}

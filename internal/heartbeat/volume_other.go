//go:build !linux

package heartbeat

func volume(string) (*uint64, *uint64) { return nil, nil }

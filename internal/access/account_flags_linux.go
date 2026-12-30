package access

import "syscall"

// Avoid waiting on a FIFO if an export is replaced between stat and open.
func init() {
	accountReadFlags |= syscall.O_NONBLOCK | syscall.O_NOFOLLOW
}

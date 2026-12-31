package notification

import (
	"errors"
	"os"
	"strconv"
)

const (
	DefaultFailureMinutes = 60
	MaxFailureMinutes     = 7 * 24 * 60
)

// FailureMinutes reads the same setting for the console and worker.
// Only an absent setting uses the default. An explicit zero is invalid.
func FailureMinutes() (int, error) {
	value, set := os.LookupEnv("WARDSTACK_DELIVERY_FAILURE_MINUTES")
	if !set {
		return DefaultFailureMinutes, nil
	}
	n, err := strconv.Atoi(value)
	if err != nil || n < 1 || n > MaxFailureMinutes || strconv.Itoa(n) != value {
		return 0, errors.New("WARDSTACK_DELIVERY_FAILURE_MINUTES must be a whole number from 1 to 10080")
	}
	return n, nil
}

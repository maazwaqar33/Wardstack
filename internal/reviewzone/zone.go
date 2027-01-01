// Package reviewzone validates schedule zones for owner decisions and recovery.
package reviewzone

import (
	"errors"
	"regexp"
	"time"
	_ "time/tzdata"
)

var pattern = regexp.MustCompile(`^(UTC|[A-Za-z_]+(/[A-Za-z0-9_+-]+){1,2})$`)

// Load accepts UTC or an explicit location in the installation zone database.
func Load(name string) (*time.Location, error) {
	if len(name) > 64 || !pattern.MatchString(name) {
		return nil, errors.New("invalid review zone")
	}
	return time.LoadLocation(name)
}

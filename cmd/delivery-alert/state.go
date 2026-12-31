package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	bolt "go.etcd.io/bbolt"

	"github.com/maazwaqar33/Wardstack/internal/notification"
	"github.com/maazwaqar33/Wardstack/internal/receiver"
)

const (
	maxAttempts = 3
	maxAge      = 2 * time.Minute
	maxSkew     = 5 * time.Second
)

var (
	bucket       = []byte("delivery-alert-v1")
	record       = []byte("episode")
	errPending   = errors.New("alert delivery pending a fresh confirming check")
	errExhausted = errors.New("alert delivery stopped, reconcile with receiver")
)

// One bounded record per dedicated state directory. Active describes the
// observed episode, even if a previous HTTP acknowledgement was lost.
type episode struct {
	Binding [32]byte
	Last    time.Time
	Active  bool
	Pending *attempt
}

type attempt struct {
	Reading notification.CheckResult
	Count   int
	Next    time.Time
}

func openState(dir string, readOnly bool) (*bolt.DB, error) {
	if !filepath.IsAbs(dir) || filepath.Clean(dir) != dir {
		return nil, errConfig
	}
	st, err := os.Lstat(dir)
	if err != nil {
		return nil, err
	}
	if !st.IsDir() || st.Mode().Perm() != 0700 {
		return nil, errState
	}
	path := filepath.Join(dir, "delivery-alert.bolt")
	st, err = os.Lstat(path)
	if err != nil && (readOnly || !os.IsNotExist(err)) {
		return nil, err
	}
	if err == nil && (!st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0 || st.Size() == 0) {
		return nil, errState
	}
	// A status reader takes a shared lock. Only the sender can create the file.
	return bolt.Open(path, 0600, &bolt.Options{ReadOnly: readOnly, Timeout: time.Second, MaxSize: 8 << 20})
}

func binding(endpoint string, r notification.CheckResult) [32]byte {
	return sha256.Sum256([]byte(fmt.Sprintf("%s/%d/%d/%d", endpoint, r.Workspace, r.Location, r.Threshold)))
}

func (s *episode) load(db *bolt.DB, endpoint string, r notification.CheckResult) error {
	want := binding(endpoint, r)
	return db.View(func(tx *bolt.Tx) error {
		b := tx.Bucket(bucket)
		if b == nil {
			if name, _ := tx.Cursor().First(); name != nil {
				return errState
			}
			s.Binding = want
			return nil
		}
		if !exactJSON(b.Get(record), s) || s.Binding != want || s.Last.IsZero() {
			return errState
		}
		if p := s.Pending; p != nil {
			status, code := p.Reading.Classify()
			if p.Count < 1 || p.Count > maxAttempts || p.Next.IsZero() || p.Reading.Observed.IsZero() ||
				p.Reading.Observed.After(s.Last) || binding(endpoint, p.Reading) != want || status != p.Reading.Status ||
				(s.Active && code != notification.ExitPersistent) || (!s.Active && code != notification.ExitClear) {
				return errState
			}
		}
		return nil
	})
}

func (s *episode) save(db *bolt.DB) error {
	data, err := json.Marshal(s)
	if err != nil {
		return errState
	}
	err = db.Update(func(tx *bolt.Tx) error {
		b, err := tx.CreateBucketIfNotExists(bucket)
		if err != nil {
			return err
		}
		return b.Put(record, data)
	})
	if err != nil {
		return errState
	}
	return nil
}

func process(ctx context.Context, db *bolt.DB, client *receiver.Receiver, r notification.CheckResult) error {
	var s episode
	if s.load(db, client.Endpoint(), r) != nil {
		return errState
	}
	if ctx.Err() != nil {
		return errUnavailable
	}
	now := time.Now().UTC()
	if !r.Observed.After(s.Last) || now.Sub(r.Observed) > maxAge || r.Observed.Sub(now) > maxSkew {
		return errStale
	}
	s.Last = r.Observed
	// Recent and incomplete results advance the watermark without closing
	// an episode or authorizing a retry of an unconfirmed transition.
	if r.Persistent == 0 && r.Unresolved != 0 {
		if err := s.save(db); err != nil {
			return err
		}
		if r.Unknown != 0 {
			return errIncomplete
		}
		return s.Pending.outcome()
	}
	active := r.Persistent > 0
	if active != s.Active {
		// Newer confirmed state supersedes any outstanding opposite event.
		s.Active = active
		s.Pending = &attempt{Reading: r}
	}
	p := s.Pending
	if p == nil || p.Count >= maxAttempts || now.Before(p.Next) {
		if err := s.save(db); err != nil {
			return err
		}
		return p.outcome()
	}

	// Reserve the attempt before sending. A crash consumes one attempt and
	// the same original body and key can be retried after the backoff.
	p.Count++
	p.Next = now.Add(time.Minute)
	if p.Count > 1 {
		p.Next = now.Add(5 * time.Minute)
	}
	if err := s.save(db); err != nil {
		return err
	}
	body, err := json.Marshal(p.Reading)
	if err != nil {
		return errState
	}
	key := sha256.Sum256(append(s.Binding[:], body...))
	switch client.Post(ctx, body, key) {
	case nil:
		s.Pending = nil
	case receiver.ErrRejected:
		p.Count = maxAttempts
	default:
		return p.outcome()
	}
	if err := s.save(db); err != nil {
		return err
	}
	return s.Pending.outcome()
}

func (p *attempt) outcome() error {
	switch {
	case p == nil:
		return nil
	case p.Count >= maxAttempts:
		return errExhausted
	default:
		return errPending
	}
}

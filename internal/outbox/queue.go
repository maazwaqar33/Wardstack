// Package outbox stores bounded, encrypted agent samples across restarts.
package outbox

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"os"
	"path/filepath"
	"time"

	bolt "go.etcd.io/bbolt"
)

const Capacity = 10080
const quarantineLimit = 128

var ErrFull = errors.New("sample queue full")
var pending = []byte("pending")
var rejected = []byte("rejected")
var meta = []byte("meta")

type Queue struct {
	db   *bolt.DB
	aead cipher.AEAD
	cert [32]byte
}

type Counts struct {
	Pending              uint32
	Quarantined, Refused uint64
}

type Entry struct {
	Key, Body []byte
	Corrupt   bool
}

func CreateKey(path string) error {
	var key [32]byte
	rand.Read(key[:])
	defer clear(key[:])
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, err = f.Write(key[:])
	return errors.Join(err, f.Sync(), f.Close())
}

func Open(dir string, key []byte, cert [32]byte) (*Queue, error) {
	st, err := os.Lstat(dir)
	if err != nil || !filepath.IsAbs(dir) || filepath.Clean(dir) != dir || !st.IsDir() || st.Mode().Perm() != 0700 || len(key) != 32 {
		return nil, errors.New("require private absolute queue directory (0700) and 32-byte key")
	}
	path := filepath.Join(dir, "samples.bolt")
	st, err = os.Lstat(path)
	if !os.IsNotExist(err) && (err != nil || !st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0) {
		return nil, errors.New("invalid queue file")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return nil, err
	}
	db, err := bolt.Open(path, 0600, &bolt.Options{Timeout: time.Second, MaxSize: 128 << 20})
	if err != nil {
		return nil, err
	}
	q := &Queue{db: db, aead: aead, cert: cert}
	// A changed key or enrollment must never turn the backlog into another
	// source's samples or a batch of apparent authentication failures.
	err = db.Update(func(tx *bolt.Tx) error {
		marker := []byte("binding-v1")
		if m := tx.Bucket(meta); m != nil {
			if _, err := aead.Open(nil, nil, m.Get(marker), cert[:]); err != nil || tx.Bucket(pending) == nil || tx.Bucket(rejected) == nil {
				return errors.New("queue binding failed, check key and certificate")
			}
			return nil
		}
		for _, name := range [][]byte{pending, rejected, meta} {
			if _, err := tx.CreateBucket(name); err != nil {
				return err
			}
		}
		return tx.Bucket(meta).Put(marker, aead.Seal(nil, nil, nil, cert[:]))
	})
	if err != nil {
		db.Close()
		return nil, err
	}
	return q, nil
}

func (q *Queue) Close() error { return q.db.Close() }

func count(m *bolt.Bucket, name string) uint64 {
	if v := m.Get([]byte(name)); len(v) == 8 {
		return binary.BigEndian.Uint64(v)
	}
	return 0
}

func set(m *bolt.Bucket, name string, n uint64) error {
	return m.Put([]byte(name), binary.BigEndian.AppendUint64(nil, n))
}

func (q *Queue) Counts() (c Counts, err error) {
	err = q.db.View(func(tx *bolt.Tx) error {
		m := tx.Bucket(meta)
		c = Counts{uint32(count(m, "pending")), count(m, "rejected"), count(m, "refused")}
		return nil
	})
	return
}

func (q *Queue) aad(key []byte) []byte { return append(q.cert[:], key...) }

func (q *Queue) Add(body []byte) error {
	if len(body) == 0 || len(body) > 1024 {
		return errors.New("invalid sample size")
	}
	full := false
	err := q.db.Update(func(tx *bolt.Tx) error {
		m, b := tx.Bucket(meta), tx.Bucket(pending)
		n := count(m, "pending")
		if n >= Capacity {
			full = true
			return set(m, "refused", count(m, "refused")+1)
		}
		seq, err := b.NextSequence()
		if err != nil {
			return err
		}
		key := binary.BigEndian.AppendUint64(nil, seq)
		if err = b.Put(key, q.aead.Seal(nil, nil, body, q.aad(key))); err != nil {
			return err
		}
		return set(m, "pending", n+1)
	})
	if err == nil && full {
		return ErrFull
	}
	return err
}

func (q *Queue) Peek(newest bool) (e Entry, err error) {
	err = q.db.View(func(tx *bolt.Tx) error {
		c := tx.Bucket(pending).Cursor()
		get := c.First
		if newest {
			get = c.Last
		}
		k, v := get()
		if k == nil {
			return nil
		}
		e.Key = append([]byte(nil), k...)
		body, err := q.aead.Open(nil, nil, v, q.aad(k))
		e.Body, e.Corrupt = body, err != nil
		return nil
	})
	return
}

// Resolve removes one acknowledged sample or moves the original ciphertext
// into quarantine atomically. A zero reason denotes acknowledgement.
func (q *Queue) Resolve(key []byte, reason uint16) error {
	return q.db.Update(func(tx *bolt.Tx) error {
		m, b := tx.Bucket(meta), tx.Bucket(pending)
		v := b.Get(key)
		if v == nil {
			return nil
		}
		if reason != 0 {
			r := tx.Bucket(rejected)
			n := count(m, "rejected")
			if n >= quarantineLimit {
				first, _ := r.Cursor().First()
				if err := r.Delete(first); err != nil {
					return err
				}
			}
			value := append(binary.BigEndian.AppendUint16(nil, reason), v...)
			if err := r.Put(key, value); err != nil {
				return err
			}
			if err := set(m, "rejected", n+1); err != nil {
				return err
			}
		}
		if err := b.Delete(key); err != nil {
			return err
		}
		return set(m, "pending", count(m, "pending")-1)
	})
}

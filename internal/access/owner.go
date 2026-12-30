// Package access manages an installation owner and inventory operators in one configured scope.
package access

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/go-webauthn/webauthn/webauthn"
	"golang.org/x/crypto/argon2"
)

type owner struct {
	Installation *installation `json:"installation,omitempty"`
	ID           []byte
	Name         string
	Salt, Hash   []byte
	Keys         []webauthn.Credential
	revision     uint64
	session      []byte
}

// Labels describe the existing installation. Scope IDs, origin and network
// permissions always come from the service configuration.
type installation struct {
	Organization string `json:"organization"`
	Workspace    string `json:"workspace"`
	Location     string `json:"location"`
	Profile      string `json:"profile"`
}

func (i *installation) valid() bool {
	if i == nil || (i.Profile != "native" && i.Profile != "compose" && i.Profile != "source") {
		return false
	}
	for _, label := range []string{i.Organization, i.Workspace, i.Location} {
		if label == "" || strings.TrimSpace(label) != label || utf8.RuneCountInString(label) > 80 {
			return false
		}
		for _, c := range label {
			if !unicode.IsPrint(c) || c == utf8.RuneError {
				return false
			}
		}
	}
	return true
}

func (o *owner) WebAuthnID() []byte                         { return o.ID }
func (o *owner) WebAuthnName() string                       { return o.Name }
func (o *owner) WebAuthnDisplayName() string                { return o.Name }
func (o *owner) WebAuthnCredentials() []webauthn.Credential { return o.Keys }

var denied = errors.New("access denied")
var names = regexp.MustCompile("^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$")

func random(n int) []byte                 { b := make([]byte, n); rand.Read(b); return b }
func secret() string                      { return base64.RawURLEncoding.EncodeToString(random(32)) }
func digest(v string) []byte              { h := sha256.Sum256([]byte(v)); return h[:] }
func same(a, b []byte) bool               { return len(a) > 0 && subtle.ConstantTimeCompare(a, b) == 1 }
func derive(p string, salt []byte) []byte { return argon2.IDKey([]byte(p), salt, 3, 64*1024, 1, 32) }
func (o *owner) password(p string) error {
	if utf8.RuneCountInString(p) < 15 || len(p) > 512 || !utf8.ValidString(p) {
		return denied
	}
	o.Salt = random(16)
	o.Hash = derive(p, o.Salt)
	return nil
}

func newVault(key []byte) (cipher.AEAD, error) {
	if len(key) != 32 {
		return nil, errors.New("expected a 32-byte owner encryption key")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCMWithRandomNonce(block)
}

func (s *Server) load(ctx context.Context, tx *sql.Tx) (*owner, error) {
	o := new(owner)
	var blob []byte
	err := tx.QueryRowContext(ctx, `SELECT revision, protected_record,
 IF(session_expiry > UTC_TIMESTAMP(6),session_digest,NULL)
 FROM installation_owner WHERE singleton=1 FOR UPDATE`).Scan(&o.revision, &blob, &o.session)
	if errors.Is(err, sql.ErrNoRows) {
		return o, nil
	}
	if err != nil {
		return nil, err
	}
	return s.openOwner(o, blob)
}

func (s *Server) openOwner(o *owner, blob []byte) (*owner, error) {
	if len(blob) < s.vault.Overhead() {
		return nil, denied
	}
	raw, err := s.vault.Open(nil, nil, blob, s.binding())
	if err != nil {
		return nil, err
	}
	defer clear(raw)
	if json.Unmarshal(raw, o) != nil || len(o.Keys) != 2 || len(o.Salt) != 16 || len(o.Hash) != 32 || len(o.ID) != 32 {
		return nil, denied
	}
	return o, nil
}

func (s *Server) save(ctx context.Context, tx *sql.Tx, o *owner, session string) error {
	raw, err := json.Marshal(o)
	if err != nil {
		return err
	}
	defer clear(raw)
	blob := s.vault.Seal(nil, nil, raw, s.binding())
	if o.revision == 0 {
		_, err = tx.ExecContext(ctx, "INSERT INTO installation_owner(singleton,revision,protected_record) VALUES (1,1,?)", blob)
	} else if session != "" {
		_, err = tx.ExecContext(ctx, `UPDATE installation_owner SET protected_record=?,revision=revision+1,
  session_digest=?,session_expiry=UTC_TIMESTAMP(6)+INTERVAL 15 MINUTE WHERE singleton=1`, blob, s.sessionDigest(session))
	} else {
		_, err = tx.ExecContext(ctx, "UPDATE installation_owner SET protected_record=?,revision=revision+1,session_digest=NULL,session_expiry=NULL WHERE singleton=1", blob)
	}
	return err
}

// Require two distinct credential identifiers and public keys, including during replacement.
func (o *owner) add(c *webauthn.Credential, slot int) error {
	for _, existing := range o.Keys {
		if bytes.Equal(existing.ID, c.ID) || bytes.Equal(existing.PublicKey, c.PublicKey) {
			return denied
		}
	}
	if slot < 0 {
		o.Keys = append(o.Keys, *c)
	} else {
		o.Keys[slot] = *c
	}
	return nil
}

func (s *Server) audit(ctx context.Context, tx *sql.Tx, action string, source uint64) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO access_audit (occurred_at,operation,workspace_id,location_id,source_id)
 VALUES (UTC_TIMESTAMP(6),?,?,?,NULLIF(?,0))`, action, s.workspace, s.location, source)
	return err
}

// Bound expensive login attempts across restarts. A process-local limiter also
// protects the journal. The owner record lock serializes admission.
func (s *Server) admit(ctx context.Context, tx *sql.Tx) error {
	var count int
	err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM access_audit WHERE operation='authentication.started' AND occurred_at>=UTC_TIMESTAMP(6)-INTERVAL 1 MINUTE").Scan(&count)
	if err != nil {
		return err
	}
	if count >= 10 {
		return throttled
	}
	return s.audit(ctx, tx, "authentication.started", 0)
}

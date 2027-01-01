package access

import (
	"context"
	"crypto/cipher"
	"database/sql"
	"encoding/json"
	"errors"
	"hash/maphash"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"sync"
	"time"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/maazwaqar33/Wardstack/internal/notification"
	"golang.org/x/time/rate"
)

type Config struct {
	FailureMinutes      int
	AccountFiles        *os.Root
	StorageFiles        *os.Root
	DB                  *sql.DB
	Origin              string
	Workspace, Location uint64
	Network, Agents     netip.Prefix
	Key                 []byte
	Bootstrap           string
	BootstrapUntil      time.Time
	Page                http.Handler
}

type Server struct {
	failureMinutes        int
	accountFiles          *os.Root
	storageFiles          *os.Root
	db                    *sql.DB
	vault                 cipher.AEAD
	web                   *webauthn.WebAuthn
	origin, host          string
	workspace, location   uint64
	network, agents       netip.Prefix
	bootstrap             []byte
	bootstrapUntil        time.Time
	page                  http.Handler
	requests, enrollments *rate.Limiter
	buckets               [128]*rate.Limiter
	seed                  maphash.Seed
	capacity, streams     chan struct{}
	mu                    sync.Mutex
	flows                 map[string]*flow
}

var throttled = errors.New("too many attempts")
var domain = regexp.MustCompile("^[a-z0-9][a-z0-9.-]*[a-z0-9]$")

func New(c Config) (*Server, error) {
	if c.FailureMinutes == 0 {
		c.FailureMinutes = notification.DefaultFailureMinutes
	}
	if c.FailureMinutes < 1 || c.FailureMinutes > notification.MaxFailureMinutes {
		return nil, errors.New("delivery failure threshold must be between 1 and 10080 minutes")
	}
	u, err := url.Parse(c.Origin)
	if err != nil || u.Scheme != "https" || u.User != nil || c.Origin != "https://"+u.Host || !domain.MatchString(u.Hostname()) || c.Location == 0 || c.Workspace == 0 || !c.Network.IsValid() || !c.Agents.IsValid() {
		return nil, errors.New("invalid management origin or scope")
	}
	if _, e := netip.ParseAddr(u.Hostname()); e == nil {
		return nil, errors.New("passkeys require a DNS hostname")
	}
	web, err := webauthn.New(&webauthn.Config{
		RPID: u.Hostname(), RPDisplayName: "Wardstack", RPOrigins: []string{c.Origin},
		AuthenticatorSelection: protocol.AuthenticatorSelection{UserVerification: protocol.VerificationRequired, ResidentKey: protocol.ResidentKeyRequirementPreferred},
	})
	if err != nil {
		return nil, err
	}
	vault, err := newVault(c.Key)
	if err != nil {
		return nil, err
	}
	s := &Server{db: c.DB, web: web, origin: c.Origin, host: u.Host, workspace: c.Workspace, location: c.Location, network: c.Network, agents: c.Agents,
		vault: vault, page: c.Page, requests: rate.NewLimiter(10, 30), enrollments: rate.NewLimiter(5, 10), streams: make(chan struct{}, 8), capacity: make(chan struct{}, 2), flows: make(map[string]*flow)}
	s.seed = maphash.MakeSeed()
	s.failureMinutes = c.FailureMinutes
	s.accountFiles = c.AccountFiles
	s.storageFiles = c.StorageFiles
	for i := range s.buckets {
		s.buckets[i] = rate.NewLimiter(10, 45)
	}
	if len(c.Bootstrap) >= 32 {
		s.bootstrap = digest(c.Bootstrap)
		s.bootstrapUntil = c.BootstrapUntil
	}
	return s, nil
}

// Check validates the owner encryption key and scope before binding listeners.
func (s *Server) Check(ctx context.Context) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	o, err := s.load(ctx, tx)
	if err != nil {
		return errors.New("cannot open owner record with this origin, scope and key")
	}
	if o.revision == 0 && (!time.Now().Before(s.bootstrapUntil) || len(s.bootstrap) == 0) {
		return errors.New("initial setup requires a fresh bootstrap file")
	}
	return nil
}

func (s *Server) binding() []byte {
	return []byte(s.origin + "/" + strconv.FormatUint(s.workspace, 10) + "/" + strconv.FormatUint(s.location, 10))
}

// Bind bearer sessions to the exact console origin and installation scope.
func (s *Server) sessionDigest(token string) []byte {
	return digest(string(s.binding()) + "/session/" + token)
}

const sessionCookie = "__Host-wardstack"
const flowCookie = "__Host-ceremony"

func setCookie(w http.ResponseWriter, name, value string, seconds int) {
	http.SetCookie(w, &http.Cookie{Name: name, Value: value, MaxAge: seconds, Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode})
}
func cookie(r *http.Request, name string) string {
	c, err := r.Cookie(name)
	if err != nil {
		return ""
	}
	return c.Value
}
func allowed(r *http.Request, network netip.Prefix) bool {
	ip, err := netip.ParseAddrPort(r.RemoteAddr)
	return err == nil && r.TLS != nil && network.Contains(ip.Addr().Unmap())
}
func decode(r *http.Request, v any) error {
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if d.Decode(v) != nil || d.Decode(new(any)) != io.EOF {
		return denied
	}
	return nil
}
func reply(w http.ResponseWriter, data any, err error) {
	w.Header().Set("Content-Type", "application/json")
	switch {
	case errors.Is(err, throttled):
		w.Header().Set("Retry-After", "60")
		w.WriteHeader(http.StatusTooManyRequests)
	case errors.Is(err, denied):
		w.WriteHeader(http.StatusForbidden)
	case err != nil:
		w.WriteHeader(http.StatusServiceUnavailable)
	default:
		json.NewEncoder(w).Encode(data)
	}
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; base-uri 'none'")
	h.Set("Strict-Transport-Security", "max-age=31536000")
	queryAllowed := r.Method == "GET" && (r.URL.Path == "/v1/events" || r.URL.Path == "/v1/events/normalized" || r.URL.Path == "/v1/incidents" || r.URL.Path == "/v1/assignments" || r.URL.Path == "/v1/inventory" || r.URL.Path == "/v1/reviews" || r.URL.Path == "/v1/privilege-reviews" || r.URL.Path == "/v1/account-reviews" || r.URL.Path == "/v1/notifications" || r.URL.Path == "/v1/notifications/history")
	if !allowed(r, s.network) || r.Host != s.host || (r.URL.RawQuery != "" && !queryAllowed) {
		w.WriteHeader(403)
		return
	}
	// Bound the limiter table regardless of how many source addresses appear.
	addr, _ := netip.ParseAddrPort(r.RemoteAddr)
	bucket := maphash.String(s.seed, addr.Addr().Unmap().String()) % uint64(len(s.buckets))
	if !s.buckets[bucket].Allow() {
		reply(w, nil, throttled)
		return
	}
	if r.Method == "GET" {
		if r.URL.Path == "/state" || queryAllowed || r.URL.Path == "/v1/stream" || r.URL.Path == "/v1/operators" || r.URL.Path == "/v1/operators/activity" || r.URL.Path == "/v1/retention" {
			if !s.requests.Allow() {
				reply(w, nil, throttled)
				return
			}
			if origin := r.Header.Get("Origin"); origin != "" && origin != s.origin {
				reply(w, nil, denied)
				return
			}
			switch r.URL.Path {
			case "/v1/retention":
				s.retentionPreview(w, r)
			case "/v1/account-reviews":
				s.accountReviews(w, r)
			case "/v1/assignments":
				s.assignments(w, r)
			case "/v1/operators":
				s.operators(w, r)
			case "/v1/operators/activity":
				s.operatorActivity(w, r)
			case "/v1/incidents":
				s.incidents(w, r)
			case "/v1/privilege-reviews":
				s.privilegeReviews(w, r)
			case "/v1/reviews":
				s.reviews(w, r)
			case "/v1/notifications":
				s.notifications(w, r)
			case "/v1/notifications/history":
				s.notificationHistory(w, r)
			case "/v1/inventory":
				s.inventory(w, r)
			case "/v1/events":
				s.events(w, r)
			case "/v1/events/normalized":
				s.normalizedEvents(w, r)
			case "/v1/stream":
				s.stream(w, r)
			default:
				s.state(w, r)
			}
			return
		}
		s.page.ServeHTTP(w, r)
		return
	}
	// The custom header requires a preflight cross-origin. No CORS access is granted.
	if r.Method != "POST" || r.Header.Get("Origin") != s.origin || r.Header.Get("Content-Type") != "application/json" || r.Header.Get("X-Wardstack") != "1" {
		w.WriteHeader(403)
		return
	}
	if !s.requests.Allow() {
		reply(w, nil, throttled)
		return
	}
	select {
	case s.capacity <- struct{}{}:
		defer func() { <-s.capacity }()
	default:
		reply(w, nil, throttled)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	r = r.WithContext(ctx)
	var result any
	var err error
	switch r.URL.Path {
	case "/v1/account-reviews":
		r.Body = http.MaxBytesReader(w, r.Body, 2048)
		result, err = s.decideAccountSnapshot(r)
		if incidentError(w, err) {
			return
		}
	case "/v1/inventory/decisions":
		r.Body = http.MaxBytesReader(w, r.Body, 2048)
		result, err = s.recordInventoryDecision(r)
		if incidentError(w, err) {
			return
		}
	case "/v1/privilege-reviews":
		r.Body = http.MaxBytesReader(w, r.Body, 2048)
		result, err = s.recordPrivilegeReview(r)
		if incidentError(w, err) {
			return
		}
	case "/v1/reviews":
		r.Body = http.MaxBytesReader(w, r.Body, 2048)
		result, err = s.recordReview(r)
		if incidentError(w, err) {
			return
		}
	case "/v1/incidents/preview", "/v1/incidents/apply":
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		result, err = s.bulkDecisions(r)
		if incidentError(w, err) {
			return
		}
	case "/v1/incidents":
		r.Body = http.MaxBytesReader(w, r.Body, 2048)
		result, err = s.transition(r)
		if incidentError(w, err) {
			return
		}
	case "/begin":
		result, err = s.begin(w, r)
	case "/finish":
		result, err = s.finish(w, r)
		if errors.Is(err, conflict) {
			w.WriteHeader(http.StatusConflict)
			return
		}
	case "/logout":
		err = s.logout(w, r)
	default:
		w.WriteHeader(404)
		return
	}
	if errors.Is(err, denied) {
		// No submitted credentials, device identifiers or request bodies in the journal.
		_, auditErr := s.db.ExecContext(ctx, "INSERT INTO access_audit(occurred_at,operation,workspace_id,location_id) VALUES(UTC_TIMESTAMP(6),'access.denied',?,?)", s.workspace, s.location)
		if auditErr != nil {
			err = auditErr
		}
	}
	reply(w, result, err)
}

func (s *Server) state(w http.ResponseWriter, r *http.Request) {
	var active bool
	var blob []byte
	var revision uint64
	var remainingMS int64
	err := s.db.QueryRowContext(r.Context(), `SELECT IF(session_digest=? AND session_expiry>UTC_TIMESTAMP(6),protected_record,NULL),
 revision, COALESCE(TIMESTAMPDIFF(MICROSECOND, UTC_TIMESTAMP(6), session_expiry) DIV 1000, 0)
 FROM installation_owner WHERE singleton=1`, s.sessionDigest(cookie(r, sessionCookie))).Scan(&blob, &revision, &remainingMS)
	if errors.Is(err, sql.ErrNoRows) {
		reply(w, map[string]any{"setup": true}, nil)
		return
	}
	active = len(blob) > 0
	state := map[string]any{"active": active}
	if active {
		o, e := s.openOwner(new(owner), blob)
		if e != nil {
			reply(w, nil, e)
			return
		}
		state["installation"] = o.Installation
		// Bound in-memory owner preferences to this sign-in. The revision
		// changes on session replacement and is never used for authorization.
		state["owner_revision"] = strconv.FormatUint(revision, 10)
		state["owner_remaining_ms"] = remainingMS
	}
	if err == nil && !active && cookie(r, sessionCookie) != "" {
		v, e := s.operatorSession(r.Context(), s.db, cookie(r, sessionCookie), false)
		if e == nil {
			active = true
			state["active"] = true
			state["operator"] = v.Name
			state["role"] = v.Role
			state["assignments"] = v.Assignments
		} else if !errors.Is(e, denied) {
			err = e
		}
	}
	if active {
		state["workspace"] = strconv.FormatUint(s.workspace, 10)
		state["location"] = strconv.FormatUint(s.location, 10)
	}
	reply(w, state, err)
}
func (s *Server) logout(w http.ResponseWriter, r *http.Request) error {
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	result, err := tx.ExecContext(ctx, `UPDATE installation_owner SET revision=revision+1,session_digest=NULL,session_expiry=NULL
 WHERE singleton=1 AND session_digest=?`, s.sessionDigest(cookie(r, sessionCookie)))
	if err != nil {
		return err
	}
	if n, _ := result.RowsAffected(); n == 1 {
		if err = s.audit(ctx, tx, "logout", 0); err != nil {
			return err
		}
	} else if err = s.logoutOperator(ctx, tx, cookie(r, sessionCookie)); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	setCookie(w, sessionCookie, "", -1)
	setCookie(w, flowCookie, "", -1)
	return nil
}

package access

import (
	"bytes"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"strconv"
	"time"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/maazwaqar33/Wardstack/internal/heartbeat"
	"github.com/maazwaqar33/Wardstack/internal/store"
)

type request struct {
	Installation                      *installation
	Readings                          *uint8
	Action, Name, Password, Bootstrap string
	Source, Certificate               string
	Role, Device                      string
	Version                           uint64 `json:"version,string"`
	Days                              int
	Slot                              int
}

type flow struct {
	retention       store.RetentionPolicy
	readings        uint8
	reviewRequired  bool
	operator        *operatorFlow
	scheduleVersion uint64
	days            int
	action          string
	proof           string
	account         *owner
	pending         *webauthn.SessionData
	expires         time.Time
	register        bool
	source          uint64
	fingerprint     []byte
	slot            int
	first           []byte
}

func (s *Server) begin(w http.ResponseWriter, r *http.Request) (any, error) {
	var in request
	if decode(r, &in) != nil || len(in.Password) > 512 {
		return nil, denied
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	o, err := s.load(ctx, tx)
	if err != nil {
		return nil, err
	}
	f := &flow{account: o, action: in.Action, slot: in.Slot}
	f.reviewRequired = in.Action == "setup" || in.Action == "installation" || in.Action == "enroll" || in.Action == "rotate"
	if f.reviewRequired && r.Header.Get("X-Wardstack-Review") != "1" {
		return nil, denied
	}
	switch in.Action {
	case "installation":
		if !same(o.session, s.sessionDigest(cookie(r, sessionCookie))) || !in.Installation.valid() {
			return nil, denied
		}
		o.Installation = in.Installation
	case "setup":
		if o.revision != 0 || !in.Installation.valid() || !names.MatchString(in.Name) || !time.Now().Before(s.bootstrapUntil) || !same(s.bootstrap, digest(in.Bootstrap)) {
			return nil, denied
		}
		o.Installation = in.Installation
		o.ID = random(32)
		o.Name = in.Name
		if err = o.password(in.Password); err != nil {
			return nil, err
		}
		f.register = true
	case "login", "recover", "activate":
		if o.revision == 0 {
			return nil, denied
		}
		if err = s.admit(ctx, tx); err != nil {
			return nil, err
		}
		if err = tx.Commit(); err != nil {
			return nil, err
		}
		if in.Action == "activate" || (in.Action == "login" && in.Name != o.Name) {
			return s.beginOperator(w, ctx, in)
		}
		if in.Action == "login" {
			hash := derive(in.Password, o.Salt)
			if subtle.ConstantTimeCompare(hash, o.Hash) != 1 || in.Name != o.Name {
				return nil, denied
			}
		} else {
			if err = o.password(in.Password); err != nil || in.Name != o.Name {
				return nil, denied
			}
		}
		return s.challenge(w, f)
	case "accounts.schedule":
		if !same(o.session, s.sessionDigest(cookie(r, sessionCookie))) || (in.Days != 0 && (s.accountFiles == nil || accountActions[in.Days] == "")) {
			return nil, denied
		}
		f.source, err = strconv.ParseUint(in.Source, 10, 64)
		if err != nil || f.source == 0 || strconv.FormatUint(f.source, 10) != in.Source {
			return nil, denied
		}
		f.days, f.scheduleVersion = in.Days, in.Version
		f.action = accountActions[in.Days]
	case "operator.invite", "operator.revoke", "operator.cases.allow", "operator.cases.remove":
		if !same(o.session, s.sessionDigest(cookie(r, sessionCookie))) {
			return nil, denied
		}
		f.operator, err = operatorRequest(in, o)
		if err != nil {
			return nil, err
		}
	case "replace", "enroll", "rotate", "revoke":
		if !same(o.session, s.sessionDigest(cookie(r, sessionCookie))) {
			return nil, denied
		}
		if in.Action == "replace" {
			if in.Slot != 1 && in.Slot != 2 {
				return nil, denied
			}
		} else {
			f.source, err = strconv.ParseUint(in.Source, 10, 64)
			if err != nil || f.source == 0 {
				return nil, denied
			}
			if in.Action != "revoke" {
				if in.Readings == nil || *in.Readings > heartbeat.AllReadings {
					return nil, denied
				}
				f.retention, err = store.ReadRetention(ctx, tx, s.workspace, s.location, false)
				if err != nil {
					return nil, err
				}
				f.readings = *in.Readings
				f.fingerprint, err = hex.DecodeString(in.Certificate)
				if err != nil || len(f.fingerprint) != 32 {
					return nil, denied
				}
			}
		}
	default:
		return nil, denied
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	challenge, err := s.challenge(w, f)
	if err != nil {
		return nil, err
	}
	// Display exactly the parameters retained by this passkey ceremony.
	if f.reviewRequired {
		review := map[string]any{
			"installation": o.Installation,
			"accountFiles": s.accountFiles != nil,
			"origin":       s.origin,
			"workspace":    strconv.FormatUint(s.workspace, 10),
			"location":     strconv.FormatUint(s.location, 10),
			"management":   s.network.String(),
			"agents":       s.agents.String(),
		}
		if f.action == "enroll" || f.action == "rotate" {
			review["retention"] = f.retention
			review["readings"] = f.readings
			review["source"] = strconv.FormatUint(f.source, 10)
			review["certificate"] = hex.EncodeToString(f.fingerprint)
		}
		challenge["review"] = review
	}
	return challenge, nil
}

// Each challenge is single use, tied to an HttpOnly cookie and scoped to a
// server-side action. Only the saved parameters can be applied at completion.
func (s *Server) challenge(w http.ResponseWriter, f *flow) (map[string]any, error) {
	o := f.account
	var options any
	var err error
	kind := "get"
	if f.register {
		kind = "create"
		var exclude []protocol.CredentialDescriptor
		for _, key := range o.Keys {
			exclude = append(exclude, key.Descriptor())
		}
		opts := []webauthn.RegistrationOption{webauthn.WithExclusions(exclude)}
		if f.action == "operator.activate" {
			opts = append(opts, webauthn.WithAuthenticatorSelection(protocol.AuthenticatorSelection{
				AuthenticatorAttachment: protocol.Platform, UserVerification: protocol.VerificationRequired,
				ResidentKey: protocol.ResidentKeyRequirementPreferred,
			}))
		}
		options, f.pending, err = s.web.BeginRegistration(o, opts...)
	} else {
		allowed := *o
		if f.action == "replace" {
			allowed.Keys = []webauthn.Credential{o.Keys[2-f.slot]}
		}
		if f.action == "recover" && f.first != nil {
			allowed.Keys = nil
			for _, k := range o.Keys {
				if !bytes.Equal(f.first, k.ID) {
					allowed.Keys = append(allowed.Keys, k)
				}
			}
		}
		options, f.pending, err = s.web.BeginLogin(&allowed, webauthn.WithUserVerification(protocol.VerificationRequired))
	}
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	for k, v := range s.flows {
		if !now.Before(v.expires) {
			delete(s.flows, k)
		}
	}
	if len(s.flows) >= 64 {
		return nil, throttled
	}
	key := secret()
	f.expires = now.Add(2 * time.Minute)
	f.proof = secret()
	s.flows[key] = f
	setCookie(w, flowCookie, key, 120)
	result := map[string]any{"kind": kind, "options": options, "proof": f.proof}
	if f.action == "operator.activate" {
		result["enrollment"] = map[string]string{"role": f.operator.Role, "workspace": strconv.FormatUint(s.workspace, 10), "location": strconv.FormatUint(s.location, 10)}
	}
	return result, nil
}

func (s *Server) finish(w http.ResponseWriter, r *http.Request) (any, error) {
	key := cookie(r, flowCookie)
	s.mu.Lock()
	f := s.flows[key]
	delete(s.flows, key)
	s.mu.Unlock()
	setCookie(w, flowCookie, "", -1)
	if f == nil || !time.Now().Before(f.expires) || subtle.ConstantTimeCompare([]byte(f.proof), []byte(r.Header.Get("X-Ceremony"))) != 1 {
		return nil, denied
	}
	o := f.account
	if f.reviewRequired {
		if r.Header.Get("X-Wardstack-Review") != "1" {
			return nil, denied
		}
		f.reviewRequired = false
	}
	if f.register {
		c, err := s.web.FinishRegistration(o, *f.pending, r)
		if err != nil {
			return nil, denied
		}
		slot := -1
		if f.action == "replace" {
			slot = f.slot - 1
		}
		if err = o.add(c, slot); err != nil {
			return nil, err
		}
		if f.action == "operator.activate" {
			return s.finishOperator(w, r.Context(), f)
		}
		if len(o.Keys) < 2 {
			return s.challenge(w, f)
		}
	} else {
		c, err := s.web.FinishLogin(o, *f.pending, r)
		if err != nil || c.Authenticator.CloneWarning {
			return nil, denied
		}
		found := false
		for i := range o.Keys {
			if bytes.Equal(o.Keys[i].ID, c.ID) {
				if (f.action == "replace" && i == f.slot-1) || bytes.Equal(c.ID, f.first) {
					return nil, denied
				}
				o.Keys[i] = *c
				found = true
			}
		}
		if !found {
			return nil, denied
		}
		if f.action == "operator.login" {
			return s.finishOperator(w, r.Context(), f)
		}
		if f.action == "recover" && f.first == nil {
			f.first = c.ID
			return s.challenge(w, f)
		}
		if f.action == "replace" {
			f.register = true
			return s.challenge(w, f)
		}
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	current, err := s.load(ctx, tx)
	if err != nil {
		return nil, err
	}
	if current.revision != o.revision {
		return nil, denied
	}
	response := map[string]any{"done": true}
	session := ""
	switch f.action {
	case "installation":
		if !same(current.session, s.sessionDigest(cookie(r, sessionCookie))) {
			return nil, denied
		}
		session = secret()
	case "accounts.daily", "accounts.weekly", "accounts.monthly30", "accounts.pause":
		if !same(current.session, s.sessionDigest(cookie(r, sessionCookie))) {
			return nil, denied
		}
		if err = s.saveAccountSchedule(ctx, tx, f); err != nil {
			return nil, err
		}
		session = secret()
	case "setup":
		if !time.Now().Before(s.bootstrapUntil) {
			return nil, denied
		}
	case "login":
		session = secret()
	case "recover", "replace":
		if f.action == "replace" && !same(current.session, s.sessionDigest(cookie(r, sessionCookie))) {
			return nil, denied
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM enrollment_grants WHERE workspace_id=? AND location_id=?", s.workspace, s.location); err != nil {
			return nil, err
		}
		// End operator sessions and invalidate outstanding challenges and invites.
		if _, err = tx.ExecContext(ctx, `UPDATE management_operators SET revision=revision+1,session_digest=NULL,session_expiry=NULL,
		 revoked_at=IF(registered_at IS NULL,UTC_TIMESTAMP(6),NULL),invite_digest=NULL,invite_expiry=NULL`+operatorScope+
			" AND revoked_at IS NULL", s.workspace, s.location); err != nil {
			return nil, err
		}
	case "operator.invite", "operator.revoke", "operator.cases.allow", "operator.cases.remove":
		if !same(current.session, s.sessionDigest(cookie(r, sessionCookie))) {
			return nil, denied
		}
		code, err := s.manageOperator(ctx, tx, f)
		if err != nil {
			return nil, err
		}
		if code != "" {
			response["token"] = code
		}
		session = secret()
	case "enroll", "rotate", "revoke":
		if !same(current.session, s.sessionDigest(cookie(r, sessionCookie))) {
			return nil, denied
		}
		if f.action != "revoke" {
			policy, e := store.ReadRetention(ctx, tx, s.workspace, s.location, true)
			if e != nil {
				return nil, e
			}
			if policy.Version != f.retention.Version {
				return nil, conflict
			}
		}
		code, err := s.manage(ctx, tx, f)
		if err != nil {
			return nil, err
		}
		if code != "" {
			response["token"] = code
		}
		session = secret()
	default:
		return nil, denied
	}
	if err = s.save(ctx, tx, o, session); err != nil {
		return nil, err
	}
	if f.operator == nil {
		if err = s.audit(ctx, tx, f.action, f.source); err != nil {
			return nil, err
		}
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	if session == "" {
		setCookie(w, sessionCookie, "", -1)
	} else {
		setCookie(w, sessionCookie, session, 900)
	}
	return response, nil
}

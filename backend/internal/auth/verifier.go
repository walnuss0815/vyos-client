package auth

import (
	"context"
	"crypto/subtle"
	"errors"
)

// ErrInvalidCredentials is returned by a CredentialVerifier's Verify
// for any incorrect username/password, and also (deliberately, to
// avoid leaking which check failed) when the source is currently
// rate-limited after too many failures — callers should present a
// generic "invalid credentials" message either way, and separately
// surface Retry-After style backoff information from the limiter if
// desired.
var ErrInvalidCredentials = errors.New("auth: invalid credentials")

// What a CredentialVerifier's VerifyLogin returns if the password is right, but
// the one-time code isn't. Callers may tell the user, who knows the password.
var (
	ErrOTPRequired = errors.New("auth: one-time code required")
	ErrOTPWrong    = errors.New("auth: wrong one-time code")
	ErrOTPUsed     = errors.New("auth: one-time code already used")
)

// CredentialVerifier checks a submitted username/password and reports
// whether they're valid, honoring per-source rate limiting. sourceKey
// should uniquely identify the caller for rate-limiting purposes
// (typically client IP). Two implementations exist, selected at
// startup by AUTH_MODE (see docs/security.md):
// StaticVerifier (AUTH_MODE=static, the single shared UI admin
// account) and VyOSUserVerifier (AUTH_MODE=vyos-users, verifies
// against a real VyOS local user's own password).
type CredentialVerifier interface {
	Verify(ctx context.Context, sourceKey, username, password string) error
	// VerifyLogin is Verify for a login: users who have a one-time code need
	// it too. otpCode is empty if none was entered.
	VerifyLogin(ctx context.Context, sourceKey, username, password, otpCode string) error
}

// StaticVerifier checks submitted credentials against the single
// shared UI admin account (AUTH_MODE=static), entirely independent of
// VyOS's own user database.
type StaticVerifier struct {
	adminUser string
	adminHash string
	limiter   *LoginLimiter
}

// NewStaticVerifier constructs a StaticVerifier for the given admin
// username and bcrypt password hash (UI_ADMIN_USER /
// UI_ADMIN_PASSWORD_HASH).
func NewStaticVerifier(adminUser, adminHash string, limiter *LoginLimiter) *StaticVerifier {
	return &StaticVerifier{adminUser: adminUser, adminHash: adminHash, limiter: limiter}
}

// Verify checks username/password against the configured admin
// account, honoring per-source rate limiting. ctx is unused (this
// verifier never makes a network call) but required to satisfy
// CredentialVerifier.
func (v *StaticVerifier) Verify(_ context.Context, sourceKey, username, password string) error {
	if allowed, _ := v.limiter.Reserve(sourceKey); !allowed {
		return ErrInvalidCredentials
	}

	// Constant-time username comparison, then bcrypt for the password
	// (which is constant-time with respect to the stored hash on its
	// own). Both checks always run so a mismatched username doesn't
	// short-circuit faster than a mismatched password would, avoiding
	// a timing oracle for username enumeration.
	userOK := subtle.ConstantTimeCompare([]byte(username), []byte(v.adminUser)) == 1
	passOK := VerifyPassword(v.adminHash, password)

	if !userOK || !passOK {
		// Already counted as a failure by Reserve.
		return ErrInvalidCredentials
	}

	v.limiter.RecordSuccess(sourceKey)
	return nil
}

// VerifyLogin is the same as Verify: the shared account has no one-time code.
func (v *StaticVerifier) VerifyLogin(ctx context.Context, sourceKey, username, password, _ string) error {
	return v.Verify(ctx, sourceKey, username, password)
}

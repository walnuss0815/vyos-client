package auth

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// ErrAuthBackendUnavailable is returned by VyOSUserVerifier.Verify
// when looking up the target user's config from VyOS's REST API
// itself fails (network error, VyOS API down/restarting, etc.), or
// while VyOS hasn't loaded its configuration yet —
// distinct from ErrInvalidCredentials so callers can tell "VyOS is
// unreachable" apart from "wrong password" and surface a more useful
// message, rather than telling someone their password is wrong when
// the real problem is VyOS's API being unreachable.
var ErrAuthBackendUnavailable = errors.New("auth: unable to reach VyOS's API to verify credentials")

// ConfigReader is the subset of *vyos.Client's read surface
// VyOSUserVerifier needs. Defined here, in package auth, rather than
// depending on the concrete *vyos.Client type, so this package stays
// unit-testable with a lightweight fake — *vyos.Client already
// satisfies this interface structurally, no glue code required.
type ConfigReader interface {
	ReturnValue(ctx context.Context, path []string) (string, error)
	Exists(ctx context.Context, path []string) (bool, error)
}

// VyOSUserVerifier checks submitted credentials against VyOS's own
// `system login user <name>` accounts (AUTH_MODE=vyos-users), reading
// the target user's `authentication encrypted-password` hash via
// VyOS's REST API (using the backend's existing VYOS_API_KEY — no
// separate credential needed) and verifying it with the same
// crypt(3)-style scheme VyOS itself uses. See
// docs/security.md for the full design rationale and known
// limitations (RADIUS/TACACS+-backed users aren't representable this
// way; login now depends on VyOS's API being reachable).
type VyOSUserVerifier struct {
	config  ConfigReader
	limiter *LoginLimiter
	used    usedOTPCodes
}

// NewVyOSUserVerifier constructs a VyOSUserVerifier. config is
// typically the backend's single shared *vyos.Client.
func NewVyOSUserVerifier(config ConfigReader, limiter *LoginLimiter) *VyOSUserVerifier {
	return &VyOSUserVerifier{config: config, limiter: limiter}
}

// Verify checks username/password against VyOS's system login user
// tree, honoring per-source rate limiting exactly like StaticVerifier.
func (v *VyOSUserVerifier) Verify(ctx context.Context, sourceKey, username, password string) error {
	return v.limited(sourceKey, func() error {
		return v.checkPassword(ctx, username, password)
	})
}

// VerifyLogin is Verify, and then asks for the one-time code of users who have
// one. A wrong code counts as a failed attempt. A right password without a code
// neither counts nor clears the ones before, or whoever knows the password
// could guess codes without a limit.
func (v *VyOSUserVerifier) VerifyLogin(ctx context.Context, sourceKey, username, password, otpCode string) error {
	return v.limited(sourceKey, func() error {
		if err := v.checkPassword(ctx, username, password); err != nil {
			return err
		}
		return v.checkOTP(ctx, username, otpCode)
	})
}

// limited runs check with the limit for failed attempts.
func (v *VyOSUserVerifier) limited(sourceKey string, check func() error) error {
	if allowed, _ := v.limiter.Reserve(sourceKey); !allowed {
		return ErrInvalidCredentials
	}

	err := check()
	if errors.Is(err, ErrAuthBackendUnavailable) || errors.Is(err, ErrOTPRequired) {
		// Refunded rather than counted as a failed attempt: it isn't the
		// caller's fault their attempt didn't verify, and counting it
		// would let VyOS API flakiness alone burn through a
		// legitimate user's rate-limit budget.
		v.limiter.Refund(sourceKey)
		return err
	}
	if err != nil {
		// Already counted as a failure by Reserve.
		return err
	}

	v.limiter.RecordSuccess(sourceKey)
	return nil
}

func (v *VyOSUserVerifier) checkPassword(ctx context.Context, username, password string) error {
	ok, err := v.check(ctx, username, password)
	if err == nil && !ok {
		return ErrInvalidCredentials
	}
	return err
}

// checkOTP checks the one-time code of a user whose password is right. Only
// then, so that its requests to VyOS don't tell anybody else which users have
// one. Whatever can't be read is an error: nobody gets in without the code
// because a request failed.
func (v *VyOSUserVerifier) checkOTP(ctx context.Context, username, code string) error {
	keyPath := userPath(username, "authentication", "otp", "key")
	// Asked separately, because VyOS returns an empty value for a missing node.
	exists, err := v.config.Exists(ctx, keyPath)
	if err != nil {
		return fmt.Errorf("%w: checking for a one-time code: %w", ErrAuthBackendUnavailable, err)
	}
	if !exists {
		return nil
	}

	text, err := v.config.ReturnValue(ctx, keyPath)
	if err != nil {
		return fmt.Errorf("%w: reading the key for one-time codes: %w", ErrAuthBackendUnavailable, err)
	}
	key, ok := decodeOTPKey(text)
	if !ok {
		return fmt.Errorf("%w: the key for one-time codes of user %s isn't valid base32", ErrAuthBackendUnavailable, username)
	}

	window := defaultOTPWindow
	size, err := v.config.ReturnValue(ctx, userPath(username, "authentication", "otp", "window-size"))
	if err != nil && !vyos.IsEmptyPath(err) {
		return fmt.Errorf("%w: reading the window size for one-time codes: %w", ErrAuthBackendUnavailable, err)
	}
	if size != "" {
		window, err = strconv.Atoi(size)
		if err != nil || window < 1 || window > maxOTPWindow {
			return fmt.Errorf("%w: the window size for one-time codes of user %s isn't valid: %q", ErrAuthBackendUnavailable, username, size)
		}
	}

	if code == "" {
		return ErrOTPRequired
	}
	now := time.Now()
	step, ok := matchingOTPStep(key, code, window, now)
	if !ok {
		return ErrOTPWrong
	}
	if !v.used.claim(username, step, now.Unix()/otpStepSeconds) {
		return ErrOTPUsed
	}
	return nil
}

// usernamePattern is VyOS's own rule for names. Its API ignores blanks around
// the words of a path, so "alice " would sign in as another user than "alice",
// whose one-time codes aren't used yet.
var usernamePattern = regexp.MustCompile(`^[-_a-zA-Z0-9.]{1,100}$`)

// dummyHashForTiming is a syntactically valid sha512-crypt hash with
// no correspondence to any real password (generated once via
// `mkpasswd -m sha-512 -R 656000 -S Xk3mQ9vTz2LpRw7B <random-unused-value>`).
// It uses the same rounds (656000, passlib's default for sha512_crypt)
// and 16-character salt as the hashes VyOS generates, so check runs the
// exact same crypt(3) verification cost for a
// nonexistent/disabled/passwordless username as for a real one - see
// check's own doc comment for why this matters.
const dummyHashForTiming = "$6$rounds=656000$Xk3mQ9vTz2LpRw7B$FOVqmY5Cqecii9m4VruriUDj5VAZWRmeMd7WSBs74FgdvVd5KY2mgB/z6X32HiDePW6Ir4inE6tiqzdtTZGUH1"

// check performs the actual lookup+verification, separately from rate
// limiting/error classification, to keep Verify's control flow
// readable.
//
// Once VyOS has loaded its configuration, this always performs the
// same five VyOS lookups and exactly one crypt(3) verification,
// regardless of whether the username exists, is disabled, or has no
// password configured (a username that VyOS doesn't allow only gets the
// first lookup and the crypt(3) verification) - only the final boolean
// result differs based on what those lookups actually found. This is
// deliberate: sha512-crypt verification is the dominant, most
// reliably-measurable cost in this whole check (VyOS API round-trips
// are comparatively fast and consistent), so short-circuiting before
// it - as an earlier version of this function did for a nonexistent
// user - creates a timing side-channel an unauthenticated caller can
// use to enumerate valid VyOS usernames by response time alone.
// verifier.go's StaticVerifier already avoids the equivalent issue for
// AUTH_MODE=static (see its own doc comment); this brings
// AUTH_MODE=vyos-users to the same standard. VyOS API errors (as
// opposed to negative-but-successful lookups) still return
// immediately - an actual connectivity failure isn't a
// per-username-data-dependent signal worth equalizing against. Neither
// is a configuration that isn't loaded yet: that lookup comes first and
// doesn't depend on the username.
func (v *VyOSUserVerifier) check(ctx context.Context, username, password string) (bool, error) {
	// While VyOS starts, its API answers before the configuration is loaded,
	// and everything looks missing. The API itself needs this node.
	loaded, err := v.config.Exists(ctx, []string{"service", "https"})
	if err != nil {
		return false, fmt.Errorf("%w: checking that the configuration is loaded: %w", ErrAuthBackendUnavailable, err)
	}
	if !loaded {
		return false, fmt.Errorf("%w: VyOS hasn't loaded its configuration yet", ErrAuthBackendUnavailable)
	}

	if !usernamePattern.MatchString(username) {
		verifyUnixCrypt(dummyHashForTiming, password)
		return false, nil
	}

	exists, err := v.config.Exists(ctx, userPath(username))
	if err != nil {
		return false, fmt.Errorf("%w: checking user exists: %w", ErrAuthBackendUnavailable, err)
	}

	disabled, err := v.config.Exists(ctx, userPath(username, "disable"))
	if err != nil {
		return false, fmt.Errorf("%w: checking disable flag: %w", ErrAuthBackendUnavailable, err)
	}

	hash, err := v.config.ReturnValue(ctx, userPath(username, "authentication", "encrypted-password"))
	if err != nil && !vyos.IsEmptyPath(err) {
		return false, fmt.Errorf("%w: reading encrypted-password: %w", ErrAuthBackendUnavailable, err)
	}
	noPassword := hash == ""
	if noPassword {
		// No encrypted-password configured at all (vyos.IsEmptyPath's
		// case) - shouldn't normally happen (VyOS's schema defaults
		// this leaf to "!", which verifyUnixCrypt already treats as
		// "no valid password" via its own prefix check), but handled
		// explicitly here too since ReturnValue's error path can also
		// produce an empty hash. Substituting the dummy hash keeps the
		// crypt call below at its normal cost either way; the hash is
		// public, so the result must never count for such a user.
		hash = dummyHashForTiming
	}

	// Operator-restricted users may not have full shell/API privileges
	// in VyOS, but a session here would grant them admin API access.
	operator, err := v.config.Exists(ctx, userPath(username, "operator"))
	if err != nil {
		return false, fmt.Errorf("%w: checking operator flag: %w", ErrAuthBackendUnavailable, err)
	}

	passwordMatches := verifyUnixCrypt(hash, password)
	if !exists || disabled || noPassword || operator {
		return false, nil
	}
	return passwordMatches, nil
}

// userPath builds a `system login user <name> ...suffix` config path.
// Always allocates a fresh backing array, so callers making multiple
// calls with different suffixes (as check does) never risk aliasing
// bugs from appending to a shared slice.
func userPath(username string, suffix ...string) []string {
	path := make([]string, 0, 4+len(suffix))
	path = append(path, "system", "login", "user", username)
	return append(path, suffix...)
}

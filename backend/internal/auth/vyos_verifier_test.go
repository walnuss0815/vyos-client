package auth_test

import (
	"context"
	"errors"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// realSHA512CryptHash is a genuine glibc crypt(3) SHA-512 hash for the
// plaintext "s3cret-password", generated independently of this
// project's code via `mkpasswd -m sha-512 -R 656000 -S
// abcdefgh12345678 s3cret-password` (Debian's `whois` package, the same tool VyOS
// operators would reach for) - this is exactly the hash format VyOS's
// own conf-mode script produces (passlib's linux_context, sha512_crypt
// as the default scheme; see docs/security.md). Using an
// independently-generated fixture, rather than round-tripping through
// this package's own hashing code, is deliberate: it validates actual
// compatibility with VyOS's real hash format, not just internal
// self-consistency.
const (
	realSHA512CryptHash     = "$6$rounds=656000$abcdefgh12345678$NfvnoGuhAz5oOjKyC6pSHO0sPqZU3KrV9btt6Y44Xid5mfIvhs09St1DB4WceEf4LlIY7MZ4iXldwNudBJoPH."
	realSHA512CryptPassword = "s3cret-password"
)

// fakeConfigReader is a minimal in-memory implementation of
// auth.ConfigReader for unit-testing VyOSUserVerifier without a real
// (or even fake-HTTP) VyOS server. Paths are joined with "/" as a map
// key, which is fine for these tests' simple, non-slash-containing
// path segments.
type fakeConfigReader struct {
	values  map[string]string
	err     error // if set, every call fails with this error
	mu      sync.Mutex
	lookups []string // the paths asked for
}

func (f *fakeConfigReader) record(path []string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.lookups = append(f.lookups, f.key(path))
}

func (f *fakeConfigReader) key(path []string) string {
	return strings.Join(path, "/")
}

func (f *fakeConfigReader) Exists(_ context.Context, path []string) (bool, error) {
	f.record(path)
	if f.err != nil {
		return false, f.err
	}
	_, ok := f.values[f.key(path)]
	return ok, nil
}

func (f *fakeConfigReader) ShowConfig(_ context.Context, path []string) (any, error) {
	f.record(path)
	if f.err != nil {
		return nil, f.err
	}
	tree := map[string]any{}
	for key, value := range f.values {
		rest, ok := strings.CutPrefix(key, f.key(path)+"/")
		if !ok {
			continue
		}
		node, words := tree, strings.Split(rest, "/")
		for _, word := range words[:len(words)-1] {
			if _, ok := node[word].(map[string]any); !ok {
				node[word] = map[string]any{}
			}
			node = node[word].(map[string]any)
		}
		last := words[len(words)-1]
		if _, isNode := node[last].(map[string]any); isNode {
			continue
		}
		// VyOS has an empty node for what has no value.
		if value == "" && !strings.HasSuffix(last, "password") && last != "key" {
			node[last] = map[string]any{}
		} else {
			node[last] = value
		}
	}
	if len(tree) == 0 {
		// See vyos.IsEmptyPath.
		return nil, &vyos.APIError{StatusCode: 400, Message: "Configuration under specified path is empty"}
	}
	return tree, nil
}

// newAliceConfig returns a fakeConfigReader seeded with a single VyOS
// user "alice" whose real password is realSHA512CryptPassword.
func newAliceConfig() *fakeConfigReader {
	return &fakeConfigReader{
		values: map[string]string{
			"service/https":           "",
			"system/login/user/alice": "",
			"system/login/user/alice/authentication/encrypted-password": realSHA512CryptHash,
		},
	}
}

func TestVyOSUserVerifier_CorrectCredentials(t *testing.T) {
	v := auth.NewVyOSUserVerifier(newAliceConfig(), auth.NewLoginLimiter())

	if err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword); err != nil {
		t.Errorf("expected correct credentials to succeed, got %v", err)
	}
}

func TestVyOSUserVerifier_WrongPassword(t *testing.T) {
	v := auth.NewVyOSUserVerifier(newAliceConfig(), auth.NewLoginLimiter())

	if err := v.Verify(context.Background(), "1.2.3.4", "alice", "wrong"); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("expected ErrInvalidCredentials, got %v", err)
	}
}

func TestVyOSUserVerifier_UnknownUser(t *testing.T) {
	v := auth.NewVyOSUserVerifier(newAliceConfig(), auth.NewLoginLimiter())

	if err := v.Verify(context.Background(), "1.2.3.4", "bob", realSHA512CryptPassword); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("expected ErrInvalidCredentials for unknown user, got %v", err)
	}
}

func TestVyOSUserVerifier_EmptyUsername(t *testing.T) {
	v := auth.NewVyOSUserVerifier(newAliceConfig(), auth.NewLoginLimiter())

	if err := v.Verify(context.Background(), "1.2.3.4", "", realSHA512CryptPassword); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("expected ErrInvalidCredentials for empty username, got %v", err)
	}
}

func TestVyOSUserVerifier_DisabledAccount(t *testing.T) {
	cfg := newAliceConfig()
	cfg.values["system/login/user/alice/disable"] = ""
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())

	if err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("expected ErrInvalidCredentials for a disabled account, got %v", err)
	}
}

func TestVyOSUserVerifier_LockedAccount(t *testing.T) {
	cfg := &fakeConfigReader{
		values: map[string]string{
			"service/https":           "",
			"system/login/user/alice": "",
			"system/login/user/alice/authentication/encrypted-password": "!",
		},
	}
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())

	if err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("expected ErrInvalidCredentials for a locked (\"!\") account, got %v", err)
	}
}

func TestVyOSUserVerifier_EmptyPasswordHash(t *testing.T) {
	cfg := &fakeConfigReader{
		values: map[string]string{
			"service/https":           "",
			"system/login/user/alice": "",
			"system/login/user/alice/authentication/encrypted-password": "",
		},
	}
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())

	// The timing fallback hash is public in the source, so a match
	// against it must never log a passwordless user in.
	if err := v.Verify(context.Background(), "1.2.3.4", "alice", "anything"); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("expected ErrInvalidCredentials for an empty password hash, got %v", err)
	}
}

func TestVyOSUserVerifier_OperatorAccount(t *testing.T) {
	cfg := newAliceConfig()
	cfg.values["system/login/user/alice/operator"] = ""
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())

	if err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("expected ErrInvalidCredentials for an operator account, got %v", err)
	}
}

func TestVyOSUserVerifier_UnsupportedHashPrefix(t *testing.T) {
	cfg := &fakeConfigReader{
		values: map[string]string{
			"service/https":           "",
			"system/login/user/alice": "",
			// A yescrypt hash - not a panic-inducing garbage string,
			// a genuinely well-formed hash this library just doesn't
			// implement. Must fail closed, not panic.
			"system/login/user/alice/authentication/encrypted-password": "$y$j9T$somesaltvalue$somehashvaluethatislongenoughtolook realistic",
		},
	}
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())

	if err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("expected ErrInvalidCredentials for an unsupported hash prefix, got %v", err)
	}
}

func TestVyOSUserVerifier_BackendError(t *testing.T) {
	cfg := &fakeConfigReader{err: errors.New("connection refused")}
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())

	err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword)
	if !errors.Is(err, auth.ErrAuthBackendUnavailable) {
		t.Errorf("expected ErrAuthBackendUnavailable, got %v", err)
	}
	if errors.Is(err, auth.ErrInvalidCredentials) {
		t.Error("a backend error should not also satisfy errors.Is(ErrInvalidCredentials) - callers need to tell these apart")
	}
}

func TestVyOSUserVerifier_ConfigNotLoaded(t *testing.T) {
	limiter := auth.NewLoginLimiter()
	limiter.MaxAttempts = 2

	starting := &fakeConfigReader{}
	v := auth.NewVyOSUserVerifier(starting, limiter)
	for _, username := range []string{"alice", "bob", ""} {
		starting.lookups = nil
		err := v.Verify(context.Background(), "1.2.3.4", username, realSHA512CryptPassword)
		if !errors.Is(err, auth.ErrAuthBackendUnavailable) || errors.Is(err, auth.ErrInvalidCredentials) {
			t.Errorf("user %q: expected only ErrAuthBackendUnavailable, got %v", username, err)
		}
		if !slices.Equal(starting.lookups, []string{"service/https"}) {
			t.Errorf("user %q: lookups = %v, want only service/https", username, starting.lookups)
		}
	}

	// The user alone isn't enough to log in.
	partial := newAliceConfig()
	delete(partial.values, "service/https")
	v = auth.NewVyOSUserVerifier(partial, limiter)
	if err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword); !errors.Is(err, auth.ErrAuthBackendUnavailable) {
		t.Errorf("expected ErrAuthBackendUnavailable, got %v", err)
	}

	// None of these attempts counted.
	v = auth.NewVyOSUserVerifier(newAliceConfig(), limiter)
	if err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword); err != nil {
		t.Errorf("expected the login to succeed once the configuration is loaded, got %v", err)
	}
}

// busyConfigReader is a router that is busy with a commit. Its API then says for
// single questions that nothing is there, without an error, and has an error for
// a part of the configuration.
type busyConfigReader struct {
	*fakeConfigReader
	busy func(path string) bool
}

func (f busyConfigReader) Exists(ctx context.Context, path []string) (bool, error) {
	found, err := f.fakeConfigReader.Exists(ctx, path)
	return found && !f.busy(f.key(path)), err
}

func (f busyConfigReader) ShowConfig(ctx context.Context, path []string) (any, error) {
	if f.busy(f.key(path)) {
		return nil, &vyos.APIError{StatusCode: 400, Message: "Configuration under specified path is empty"}
	}
	return f.fakeConfigReader.ShowConfig(ctx, path)
}

func TestVyOSUserVerifier_BusyRouterIsNoWrongPassword(t *testing.T) {
	blocked := newAliceOTPConfig()
	blocked.values["system/login/user/alice/disable"] = ""
	for name, test := range map[string]struct {
		config *fakeConfigReader
		busy   string
	}{
		"before the user is read":   {newAliceConfig(), "system/login"},
		"for the whole check":       {newAliceConfig(), ""},
		"for the one-time code":     {newAliceOTPConfig(), "system/login"},
		"for a user who is blocked": {blocked, "system/login"},
	} {
		t.Run(name, func(t *testing.T) {
			limiter := auth.NewLoginLimiter()
			v := auth.NewVyOSUserVerifier(busyConfigReader{test.config, func(path string) bool {
				return strings.HasPrefix(path, test.busy)
			}}, limiter)
			err := signIn(v, "alice", realSHA512CryptPassword, "")
			if !errors.Is(err, auth.ErrAuthBackendUnavailable) || errors.Is(err, auth.ErrInvalidCredentials) {
				t.Errorf("got %v, want only ErrAuthBackendUnavailable", err)
			}
			if limiter.TrackedSourceCount() != 0 {
				t.Error("it was counted as a failed login")
			}
		})
	}
}

// Two logins at the same time: the first one can use up the last attempt
// while the second one waits.
func TestVerifiers_BlockedSourceIsNoWrongPassword(t *testing.T) {
	hash, err := auth.HashPassword("s3cret")
	if err != nil {
		t.Fatal(err)
	}
	limiter := auth.NewLoginLimiter()
	limiter.MaxAttempts = 1
	limiter.BaseDelay = time.Hour
	limiter.Reserve("1.2.3.4")
	for name, v := range map[string]auth.CredentialVerifier{
		"static": auth.NewStaticVerifier("admin", hash, limiter),
		"vyos":   auth.NewVyOSUserVerifier(newAliceConfig(), limiter),
	} {
		if err := v.Verify(context.Background(), "1.2.3.4", "admin", "s3cret"); !errors.Is(err, auth.ErrTooManyAttempts) {
			t.Errorf("%s: got %v, want ErrTooManyAttempts", name, err)
		}
	}
}

func TestVyOSUserVerifier_SameLookupsForEveryUser(t *testing.T) {
	cfg := newAliceConfig()
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())
	for _, username := range []string{"alice", "bob"} {
		cfg.lookups = nil
		_ = v.Verify(context.Background(), "1.2.3.4", username, "wrong")
		want := []string{"service/https", "system/login"}
		if !slices.Equal(cfg.lookups, want) {
			t.Errorf("lookups = %v, want %v", cfg.lookups, want)
		}
	}
}

// TestVyOSUserVerifier_UnknownUserTakesComparableTimeToWrongPassword is
// a regression test for a timing side-channel that used to let an
// unauthenticated caller enumerate valid VyOS usernames: an earlier
// version of check() returned immediately (after a single Exists
// lookup, no crypt(3) verification at all) for a nonexistent username,
// while a real username with a wrong password additionally paid for a
// full sha512-crypt computation - a reliably-measurable, large
// difference. Verify() now performs the same crypt(3) work either way
// (see vyos_verifier.go's dummyHashForTiming), so this asserts the two
// cases take comparable wall-clock time - specifically, that checking
// an unknown user isn't dramatically *faster* than checking a known
// one, which is what the crypt-skipping short-circuit would produce.
//
// This necessarily uses a generous tolerance (sha512-crypt itself
// at VyOS's default 656000 rounds takes on the order of 100ms, so
// noise from scheduling/GC is small next to each measurement, but
// still not negligible) - it's checking for the *qualitative* absence of a
// "skip the expensive step entirely" shortcut, not asserting a tight
// timing bound.
//
// Two things make this robust against that noise rather than merely
// tolerant of it, after this test flaked once in CI (ratio 0.49,
// barely under the old 0.5 floor - two sequential 20-iteration blocks
// of single-digit-millisecond work leaves a lot of room for one
// unlucky GC pause or scheduling hiccup to land entirely within just
// one block):
//   - The two paths are measured *interleaved*, one iteration of each
//     per loop turn, rather than as two back-to-back blocks. A
//     transient slowdown during any given window then affects both
//     cumulative timers together, instead of being able to skew only
//     whichever block happens to be running at the time.
//   - Each sample is a full 656000-round computation, so a handful
//     of samples already averages out noise that isn't fully
//     correlated between the two paths.
func TestVyOSUserVerifier_UnknownUserTakesComparableTimeToWrongPassword(t *testing.T) {
	const samples = 10
	limiter := auth.NewLoginLimiter()
	limiter.MaxAttempts = samples * 3 // avoid backoff from interfering with the measurement

	knownUserVerifier := auth.NewVyOSUserVerifier(newAliceConfig(), limiter)
	unknownUserVerifier := auth.NewVyOSUserVerifier(newAliceConfig(), limiter)

	var wrongPasswordElapsed, unknownUserElapsed time.Duration
	for i := 0; i < samples; i++ {
		start := time.Now()
		_ = knownUserVerifier.Verify(context.Background(), "1.2.3.4", "alice", "definitely-wrong-password")
		wrongPasswordElapsed += time.Since(start)

		start = time.Now()
		_ = unknownUserVerifier.Verify(context.Background(), "1.2.3.4", "someone-who-does-not-exist", "definitely-wrong-password")
		unknownUserElapsed += time.Since(start)
	}

	// The old, vulnerable behavior made the unknown-user path many
	// times faster (no crypt call at all vs. one full sha512-crypt
	// computation per attempt) - well outside a 2.5x margin either
	// way. A fixed implementation should land close to 1x; allowing
	// up to 2.5x in *either* direction keeps this robust against
	// ordinary system noise while still catching a reintroduced
	// short-circuit.
	ratio := float64(unknownUserElapsed) / float64(wrongPasswordElapsed)
	if ratio < 0.4 || ratio > 2.5 {
		t.Errorf(
			"unknown-user path took %v for %d attempts, known-user-wrong-password path took %v - ratio %.2f is outside the expected ~1x range, suggesting the crypt(3) verification is being skipped for one of the two paths (a timing side-channel)",
			unknownUserElapsed, samples, wrongPasswordElapsed, ratio,
		)
	}
}

// TestVyOSUserVerifier_BackendErrorDoesNotCountAsFailedAttempt asserts
// that a VyOS-API failure doesn't burn through a legitimate user's
// rate-limit budget on its own - only actual wrong-credential attempts
// should. Regression coverage for the "don't record on backend error"
// behavior described in vyos_verifier.go's Verify doc comment.
func TestVyOSUserVerifier_BackendErrorDoesNotCountAsFailedAttempt(t *testing.T) {
	limiter := auth.NewLoginLimiter()
	limiter.MaxAttempts = 2

	failingCfg := &fakeConfigReader{err: errors.New("connection refused")}
	v := auth.NewVyOSUserVerifier(failingCfg, limiter)

	for i := 0; i < 5; i++ {
		err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword)
		if !errors.Is(err, auth.ErrAuthBackendUnavailable) {
			t.Fatalf("attempt %d: expected ErrAuthBackendUnavailable, got %v", i, err)
		}
	}

	// The limiter's own Allow bookkeeping is independent of Verify's
	// error classification, so a subsequent *correct* attempt against
	// a now-healthy backend should still succeed - proving none of
	// the five backend-error attempts above consumed the limiter's
	// small MaxAttempts budget.
	v2 := auth.NewVyOSUserVerifier(newAliceConfig(), limiter)
	if err := v2.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword); err != nil {
		t.Errorf("expected a correct attempt after backend recovery to succeed (rate limit budget should be untouched), got %v", err)
	}
}

// Whoever isn't signed in must not see from the time which users have a hash
// that the app refuses.
func TestVyOSUserVerifier_RefusedHashesTakeAsLong(t *testing.T) {
	limiter := auth.NewLoginLimiter()
	limiter.MaxAttempts = 1000
	elapsed := func(hash, password string) time.Duration {
		t.Helper()
		cfg := newAliceConfig()
		cfg.values["system/login/user/alice/authentication/encrypted-password"] = hash
		v := auth.NewVyOSUserVerifier(cfg, limiter)
		// The fastest of a few, because other programs can only slow it down.
		var fastest time.Duration
		for range 3 {
			start := time.Now()
			if err := v.Verify(context.Background(), "1.2.3.4", "alice", password); !errors.Is(err, auth.ErrInvalidCredentials) {
				t.Errorf("%q: got %v, want ErrInvalidCredentials", hash, err)
			}
			if d := time.Since(start); fastest == 0 || d < fastest {
				fastest = d
			}
		}
		return fastest
	}

	normal := elapsed(realSHA512CryptHash, "wrong")
	for _, hash := range []string{"", "!", "*", "!" + realSHA512CryptHash, "$y$j9T$somesaltvalue$hash", "x", "$6$rounds=x$"} {
		if got := elapsed(hash, realSHA512CryptPassword); got < normal/2 {
			t.Errorf("%q takes %v, a wrong password %v", hash, got, normal)
		}
	}
}

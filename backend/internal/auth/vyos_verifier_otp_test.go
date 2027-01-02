package auth_test

import (
	"context"
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
)

const (
	aliceOTPKey  = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
	aliceOTPPath = "system/login/user/alice/authentication/otp"
)

func newAliceOTPConfig() *fakeConfigReader {
	cfg := newAliceConfig()
	cfg.values[aliceOTPPath+"/key"] = aliceOTPKey
	return cfg
}

// appCode is what an authenticator app shows for alice, `offset` steps of 30
// seconds from now.
func appCode(t *testing.T, offset int64) string {
	t.Helper()
	key, err := base32.StdEncoding.DecodeString(aliceOTPKey)
	if err != nil {
		t.Fatal(err)
	}
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, time.Now().Unix()/30+offset)
	sum := mac.Sum(nil)
	number := binary.BigEndian.Uint32(sum[sum[19]&15:]) & 0x7fffffff
	return fmt.Sprintf("%06d", number%1_000_000)
}

func signIn(v auth.CredentialVerifier, username, password, code string) error {
	return v.VerifyLogin(context.Background(), "1.2.3.4", username, password, code)
}

func TestVyOSUserVerifier_Login_AsksForTheCode(t *testing.T) {
	v := auth.NewVyOSUserVerifier(newAliceOTPConfig(), auth.NewLoginLimiter())

	if err := signIn(v, "alice", realSHA512CryptPassword, ""); !errors.Is(err, auth.ErrOTPRequired) {
		t.Errorf("without a code: %v", err)
	}
	// Far outside of the default window.
	if err := signIn(v, "alice", realSHA512CryptPassword, appCode(t, 100)); !errors.Is(err, auth.ErrOTPWrong) {
		t.Errorf("wrong code: %v", err)
	}
	code := appCode(t, 0)
	if err := signIn(v, "alice", "wrong", code); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("wrong password with the right code: %v", err)
	}
	if err := signIn(v, "alice", realSHA512CryptPassword, code); err != nil {
		t.Errorf("right code: %v", err)
	}
	if err := signIn(v, "alice", realSHA512CryptPassword, code); !errors.Is(err, auth.ErrOTPUsed) {
		t.Errorf("used code: %v", err)
	}
	// The password alone is still enough for a backup.
	if err := v.Verify(context.Background(), "1.2.3.4", "alice", realSHA512CryptPassword); err != nil {
		t.Errorf("Verify: %v", err)
	}
}

func TestVyOSUserVerifier_Login_WithoutOneTimeCode(t *testing.T) {
	cfg := newAliceConfig()
	// Options alone don't switch it on.
	cfg.values[aliceOTPPath+"/window-size"] = "5"
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())
	for _, code := range []string{"", "123456"} {
		if err := signIn(v, "alice", realSHA512CryptPassword, code); err != nil {
			t.Errorf("code %q: %v", code, err)
		}
	}
}

func TestVyOSUserVerifier_Login_WindowSize(t *testing.T) {
	cfg := newAliceOTPConfig()
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())
	code := appCode(t, 5)
	if err := signIn(v, "alice", realSHA512CryptPassword, code); !errors.Is(err, auth.ErrOTPWrong) {
		t.Errorf("default window: %v", err)
	}
	cfg.values[aliceOTPPath+"/window-size"] = "21"
	if err := signIn(v, "alice", realSHA512CryptPassword, code); err != nil {
		t.Errorf("window of 21: %v", err)
	}
}

func TestVyOSUserVerifier_Login_CodeCountsOnceForParallelLogins(t *testing.T) {
	limiter := auth.NewLoginLimiter()
	limiter.MaxAttempts = 100
	v := auth.NewVyOSUserVerifier(newAliceOTPConfig(), limiter)
	code := appCode(t, 0)
	var wg sync.WaitGroup
	var succeeded atomic.Int32
	for range 8 {
		wg.Go(func() {
			if signIn(v, "alice", realSHA512CryptPassword, code) == nil {
				succeeded.Add(1)
			}
		})
	}
	wg.Wait()
	if got := succeeded.Load(); got != 1 {
		t.Errorf("%d logins succeeded with the same code", got)
	}
}

// VyOS's API ignores blanks around a name. Without this, "alice " would be
// another user for the app, whose codes aren't used yet.
func TestVyOSUserVerifier_RefusesNamesThatVyOSReadsAsOthers(t *testing.T) {
	name := "alice "
	cfg := newAliceOTPConfig()
	for path, value := range maps.Clone(cfg.values) {
		cfg.values[strings.Replace(path, "alice", name, 1)] = value
	}
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())
	if err := signIn(v, name, realSHA512CryptPassword, appCode(t, 0)); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Errorf("%q: got %v, want ErrInvalidCredentials", name, err)
	}
}

// The whole of `system login` is read, so no name is part of a path.
func TestVyOSUserVerifier_AcceptsANameThatStartsWithADash(t *testing.T) {
	name := "-alice"
	cfg := newAliceOTPConfig()
	for path, value := range maps.Clone(cfg.values) {
		cfg.values[strings.Replace(path, "alice", name, 1)] = value
	}
	v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())
	if err := signIn(v, name, realSHA512CryptPassword, appCode(t, 0)); err != nil {
		t.Errorf("%q: got %v", name, err)
	}
}

func TestVyOSUserVerifier_Login_FailsClosed(t *testing.T) {
	withValue := func(leaf, value string) *fakeConfigReader {
		cfg := newAliceOTPConfig()
		cfg.values[aliceOTPPath+leaf] = value
		return cfg
	}
	const badKey = "GEZDGNBVGY3TQOJQGEZDGNBV01"
	tests := map[string]auth.ConfigReader{
		"empty key":      withValue("/key", ""),
		"invalid key":    withValue("/key", badKey),
		"invalid window": withValue("/window-size", "many"),
	}
	for name, cfg := range tests {
		t.Run(name, func(t *testing.T) {
			limiter := auth.NewLoginLimiter()
			v := auth.NewVyOSUserVerifier(cfg, limiter)
			for _, code := range []string{"", appCode(t, 0)} {
				err := signIn(v, "alice", realSHA512CryptPassword, code)
				if !errors.Is(err, auth.ErrAuthBackendUnavailable) {
					t.Fatalf("code %q: %v", code, err)
				}
				if name == "invalid key" && (!strings.Contains(err.Error(), "alice") || strings.Contains(err.Error(), badKey)) {
					t.Errorf("the error should name the user, but not the key: %v", err)
				}
			}
			if limiter.TrackedSourceCount() != 0 {
				t.Error("it was counted as a failed login")
			}
		})
	}
}

func TestVyOSUserVerifier_Login_Limits(t *testing.T) {
	newVerifier := func() (*auth.LoginLimiter, *auth.VyOSUserVerifier) {
		limiter := auth.NewLoginLimiter()
		limiter.MaxAttempts = 3
		limiter.BaseDelay = time.Hour
		limiter.MaxDelay = time.Hour
		return limiter, auth.NewVyOSUserVerifier(newAliceOTPConfig(), limiter)
	}

	t.Run("wrong codes count, and the password alone resets nothing", func(t *testing.T) {
		limiter, v := newVerifier()
		for i := range 3 {
			if allowed, _ := limiter.Allow("1.2.3.4"); !allowed {
				t.Fatalf("blocked after %d wrong codes", i)
			}
			if err := signIn(v, "alice", realSHA512CryptPassword, ""); !errors.Is(err, auth.ErrOTPRequired) {
				t.Fatal(err)
			}
			if err := signIn(v, "alice", realSHA512CryptPassword, appCode(t, 100)); !errors.Is(err, auth.ErrOTPWrong) {
				t.Fatal(err)
			}
		}
		if allowed, _ := limiter.Allow("1.2.3.4"); allowed {
			t.Error("not blocked after 3 wrong codes")
		}
	})

	t.Run("a missing code never counts", func(t *testing.T) {
		_, v := newVerifier()
		for i := range 5 {
			if err := signIn(v, "alice", realSHA512CryptPassword, ""); !errors.Is(err, auth.ErrOTPRequired) {
				t.Fatalf("login %d: %v", i, err)
			}
		}
		if err := signIn(v, "alice", realSHA512CryptPassword, appCode(t, 0)); err != nil {
			t.Errorf("right code: %v", err)
		}
	})
}

// Whoever doesn't know the password can't tell from the requests whether the
// user has a one-time code.
func TestVyOSUserVerifier_Login_SameLookupsWithoutThePassword(t *testing.T) {
	var lookups [][]string
	for _, username := range []string{"alice", "bob"} {
		cfg := newAliceOTPConfig()
		v := auth.NewVyOSUserVerifier(cfg, auth.NewLoginLimiter())
		_ = signIn(v, username, "wrong", "123456")
		for i := range cfg.lookups {
			cfg.lookups[i] = strings.Replace(cfg.lookups[i], username, "NAME", 1)
		}
		lookups = append(lookups, cfg.lookups)
	}
	if !slices.Equal(lookups[0], lookups[1]) || strings.Contains(strings.Join(lookups[0], " "), "otp") {
		t.Errorf("lookups differ or name the one-time code: %v", lookups)
	}
}

// Otherwise the second step of a login would be blocked for longer after each
// failed attempt, although the first one was right.
func TestLoginLimiter_RefundEndsItsBlock(t *testing.T) {
	l := auth.NewLoginLimiter()
	l.MaxAttempts = 1
	l.BaseDelay = time.Millisecond
	l.Reserve("1.2.3.4")
	time.Sleep(5 * time.Millisecond)
	l.BaseDelay = time.Hour
	l.MaxDelay = 2 * time.Hour
	if allowed, _ := l.Reserve("1.2.3.4"); !allowed {
		t.Fatal("the first block should be over")
	}
	l.Refund("1.2.3.4")
	if allowed, _ := l.Allow("1.2.3.4"); !allowed {
		t.Error("still blocked after the refund")
	}
}

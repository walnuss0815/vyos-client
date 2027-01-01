package auth

import (
	"crypto/hmac"
	"crypto/sha1" // RFC 6238, and all that VyOS and authenticator apps agree on
	"crypto/subtle"
	"encoding/binary"
	"fmt"
	"strings"
	"sync"
	"time"
)

// One-time codes as VyOS checks them for SSH and the console, with
// google-authenticator: 6 digits from SHA-1, new every 30 seconds (RFC 6238).

const (
	otpStepSeconds   = 30
	defaultOTPWindow = 3
	maxOTPWindow     = 21 // the most that VyOS accepts as window-size
)

// decodeOTPKey reads a base32 key of any length, as VyOS accepts it. Bits at
// the end that don't fill a byte don't count. encoding/base32 refuses some of
// these lengths.
func decodeOTPKey(text string) ([]byte, bool) {
	var key []byte
	var buffer, bits uint
	for _, char := range strings.ToUpper(text) {
		value := strings.IndexRune("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", char)
		if value < 0 {
			return nil, false
		}
		buffer = buffer<<5 | uint(value)
		bits += 5
		if bits >= 8 {
			bits -= 8
			key = append(key, byte(buffer>>bits))
		}
	}
	return key, len(key) > 0
}

func otpCode(key []byte, step int64) string {
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, step)
	sum := mac.Sum(nil)
	number := binary.BigEndian.Uint32(sum[sum[len(sum)-1]&15:]) & 0x7fffffff
	return fmt.Sprintf("%06d", number%1_000_000)
}

// matchingOTPStep returns the step of 30 seconds that code belongs to, if it is
// one of the `window` codes around the current one.
func matchingOTPStep(key []byte, code string, window int, now time.Time) (int64, bool) {
	current := now.Unix() / otpStepSeconds
	for step := current - int64(window-1)/2; step <= current+int64(window)/2; step++ {
		if subtle.ConstantTimeCompare([]byte(otpCode(key, step)), []byte(code)) == 1 {
			return step, true
		}
	}
	return 0, false
}

type usedOTPCode struct {
	user string
	step int64
}

// usedOTPCodes remembers which codes have signed somebody in, for as long as
// they could be valid.
type usedOTPCodes struct {
	mu    sync.Mutex
	codes map[usedOTPCode]struct{}
}

// claim uses up the code of a step, and returns false if it already was.
func (u *usedOTPCodes) claim(user string, step, current int64) bool {
	u.mu.Lock()
	defer u.mu.Unlock()
	for code := range u.codes {
		if code.step < current-maxOTPWindow/2 {
			delete(u.codes, code)
		}
	}
	code := usedOTPCode{user, step}
	if _, used := u.codes[code]; used {
		return false
	}
	if u.codes == nil {
		u.codes = map[usedOTPCode]struct{}{}
	}
	u.codes[code] = struct{}{}
	return true
}

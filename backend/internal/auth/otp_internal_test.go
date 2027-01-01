package auth

import (
	"testing"
	"time"
)

// The key of the examples in RFC 6238, whose codes have 8 digits.
const rfcOTPKey = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"

func TestMatchingOTPStep_RFC6238(t *testing.T) {
	key, ok := decodeOTPKey(rfcOTPKey)
	if !ok || string(key) != "12345678901234567890" {
		t.Fatalf("decodeOTPKey = %q, %v", key, ok)
	}
	for seconds, code := range map[int64]string{
		59: "287082", 1111111109: "081804", 1234567890: "005924", 20000000000: "353130",
	} {
		if step, ok := matchingOTPStep(key, code, 1, time.Unix(seconds, 0)); !ok || step != seconds/30 {
			t.Errorf("at %d s: step = %d, %v", seconds, step, ok)
		}
	}
}

// As in google-authenticator, an even window has one more code after the
// current one than before it.
func TestMatchingOTPStep_Window(t *testing.T) {
	key, _ := decodeOTPKey(rfcOTPKey)
	tests := []struct {
		window               int
		fromOffset, toOffset int64
	}{{1, 0, 0}, {2, 0, 1}, {3, -1, 1}, {4, -1, 2}, {21, -10, 10}}
	const now = 41152263 // the step of 1234567890 s, with the code 005924
	for _, tt := range tests {
		for offset := int64(-12); offset <= 12; offset++ {
			_, got := matchingOTPStep(key, "005924", tt.window, time.Unix((now-offset)*30, 0))
			if want := offset >= tt.fromOffset && offset <= tt.toOffset; got != want {
				t.Errorf("window %d, code of step %+d: accepted = %v, want %v", tt.window, offset, got, want)
			}
		}
	}
}

func TestMatchingOTPStep_RefusesOtherText(t *testing.T) {
	key, _ := decodeOTPKey(rfcOTPKey)
	for _, code := range []string{"", "5924", "0005924", "005925", "00592a", "+05924", " 05924"} {
		if _, ok := matchingOTPStep(key, code, 3, time.Unix(1234567890, 0)); ok {
			t.Errorf("%q was accepted", code)
		}
	}
}

func TestDecodeOTPKey(t *testing.T) {
	if key, ok := decodeOTPKey("gezdgnbvgy3tqojqgezdgnbvgy3tqojq"); !ok || string(key) != "12345678901234567890" {
		t.Errorf("small letters: %q, %v", key, ok)
	}
	// VyOS accepts each length from 26. Bits that don't fill a byte don't count.
	if key, ok := decodeOTPKey("GEZDGNBVGY3TQOJQGEZDGNBVGY3"); !ok || string(key) != "1234567890123456" {
		t.Errorf("27 characters: %q, %v", key, ok)
	}
	for _, text := range []string{"", "GEZDGNBVGY3TQOJQGEZDGNBVG1", "GEZDGNBVGY3TQOJQ GEZDGNBVGY", "ÄÖÜ"} {
		if _, ok := decodeOTPKey(text); ok {
			t.Errorf("%q was accepted", text)
		}
	}
}

func TestUsedOTPCodes_StayBounded(t *testing.T) {
	var used usedOTPCodes
	for step := range int64(1000) {
		if !used.claim("alice", step, step) {
			t.Fatalf("step %d was refused", step)
		}
	}
	if len(used.codes) > maxOTPWindow {
		t.Errorf("%d codes are kept", len(used.codes))
	}
	if used.claim("alice", 995, 999) {
		t.Error("a used code was accepted again")
	}
	if !used.claim("bob", 995, 999) {
		t.Error("a code of another user was refused")
	}
}

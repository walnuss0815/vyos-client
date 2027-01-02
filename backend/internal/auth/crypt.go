package auth

import (
	"errors"
	"strings"

	"github.com/GehirnInc/crypt"
	_ "github.com/GehirnInc/crypt/apr1_crypt"
	_ "github.com/GehirnInc/crypt/md5_crypt"
	_ "github.com/GehirnInc/crypt/sha256_crypt"
	_ "github.com/GehirnInc/crypt/sha512_crypt"
)

// errHashRefused is returned for a hash that no password can match. That takes
// no time, unlike checking a password.
var errHashRefused = errors.New("auth: locked or unsupported password hash")

// verifyUnixCrypt reports whether plaintext matches hash, a crypt(3)
// -style hash as stored in VyOS's `system login user <name>
// authentication encrypted-password` (confirmed retrievable verbatim
// via VyOS's REST API - see docs/security.md for
// how). VyOS's own conf-mode script always produces $6$ (sha512_crypt,
// via passlib's linux_context) for auto-generated hashes, but the
// schema also accepts a hand-pasted $1$ (md5_crypt), $5$
// (sha256_crypt), or apr1 hash, all of which
// github.com/GehirnInc/crypt supports. $y$ (yescrypt) is not
// supported by this pure-Go library and is refused - VyOS never
// auto-generates one, so this only affects a manually hand-pasted
// encrypted-password.
//
// It is safe to call with attacker-controlled/malformed input: empty,
// locked ("*", or "!"-prefixed - VyOS's/glibc's "no password"
// sentinel), and unsupported-prefix hashes are all rejected before
// crypt.NewFromHash is invoked, which the library's own documentation
// warns may panic on an unrecognized prefix otherwise.
//
// Upstream limitation: sha512/sha256 crypt hashes with a "rounds="
// parameter and a salt shorter than 16 characters never verify
// (VyOS-generated hashes always use 16-character salts).
func verifyUnixCrypt(hash, plaintext string) (bool, error) {
	if hash == "" || hash == "*" || strings.HasPrefix(hash, "!") || !crypt.IsHashSupported(hash) {
		return false, errHashRefused
	}
	err := crypt.NewFromHash(hash).Verify(hash, []byte(plaintext))
	if err != nil && !errors.Is(err, crypt.ErrKeyMismatch) {
		return false, errHashRefused
	}
	return err == nil, nil
}

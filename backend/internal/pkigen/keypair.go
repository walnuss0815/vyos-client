package pkigen

import (
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"fmt"
	"strings"

	"golang.org/x/crypto/ssh"
)

// The kinds of keys without a certificate.
const (
	KeyPair Kind = "key-pair"
	SSH     Kind = "ssh"
)

// GenerateKeyPair returns a new key. The public key of SSH is a line with its
// type in front, and its private key is in the format of OpenSSH.
func GenerateKeyPair(kind Kind, keyType KeyType) (publicKey, privateKey string, err error) {
	if kind != KeyPair && kind != SSH {
		return "", "", InputError("Unknown kind of key.")
	}
	key, err := keyType.generate()
	if err != nil {
		return "", "", err
	}
	if kind == SSH {
		// VyOS accepts no other type.
		if _, isRSA := key.(*rsa.PrivateKey); !isRSA {
			return "", "", InputError("An OpenSSH key has to be an RSA key.")
		}
		public, err := ssh.NewPublicKey(key.Public())
		if err != nil {
			return "", "", fmt.Errorf("encoding the public key: %w", err)
		}
		block, err := ssh.MarshalPrivateKey(key, "")
		if err != nil {
			return "", "", fmt.Errorf("encoding the key: %w", err)
		}
		line := strings.TrimSpace(string(ssh.MarshalAuthorizedKey(public)))
		return line, base64.StdEncoding.EncodeToString(block.Bytes), nil
	}
	public, err := x509.MarshalPKIXPublicKey(key.Public())
	if err != nil {
		return "", "", fmt.Errorf("encoding the public key: %w", err)
	}
	pkcs8, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return "", "", fmt.Errorf("encoding the key: %w", err)
	}
	return base64.StdEncoding.EncodeToString(public), base64.StdEncoding.EncodeToString(pkcs8), nil
}

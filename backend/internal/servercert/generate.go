package servercert

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"fmt"
	"math/big"
	"net"
	"time"
)

// minDerivableSecretLength is what `openssl rand -hex 32` returns.
const minDerivableSecretLength = 64

// canDerive reports whether secret is certainly random. The certificate is
// public, so anyone who can connect could guess a weaker one offline, and the
// secret also signs the sessions.
func canDerive(secret []byte) bool {
	if len(secret) < minDerivableSecretLength {
		return false
	}
	digits := map[byte]bool{}
	for _, c := range bytes.ToLower(secret) {
		if (c < '0' || c > '9') && (c < 'a' || c > 'f') {
			return false
		}
		digits[c] = true
	}
	return len(digits) >= 8
}

// derive returns the same certificate for the same secret every time, byte
// for byte, because browsers remember an accepted certificate by its hash.
// Changing anything here means a new warning for every user.
func derive(secret []byte) (*tls.Certificate, error) {
	raw, err := hkdf.Key(sha256.New, secret, nil, "vyos-client tls certificate v1", 32)
	if err != nil {
		return nil, fmt.Errorf("deriving key: %w", err)
	}
	key, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), raw)
	if err != nil {
		return nil, fmt.Errorf("deriving key: %w", err)
	}
	return selfSign(key, func(template *x509.Certificate) {
		template.NotBefore = time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
		// RFC 5280's value for "doesn't expire".
		template.NotAfter = time.Date(9999, 12, 31, 23, 59, 59, 0, time.UTC)
	})
}

func random() (*tls.Certificate, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, fmt.Errorf("generating key: %w", err)
	}
	return selfSign(key, func(template *x509.Certificate) {
		template.NotBefore = time.Now().Add(-time.Hour)
		template.NotAfter = time.Now().AddDate(5, 0, 0)
	})
}

// selfSign deliberately doesn't request CA capabilities: this certificate
// never signs others, and some strict clients flag a server certificate that
// could.
func selfSign(key *ecdsa.PrivateKey, setValidity func(*x509.Certificate)) (*tls.Certificate, error) {
	public, err := key.PublicKey.Bytes()
	if err != nil {
		return nil, fmt.Errorf("encoding public key: %w", err)
	}
	// Firefox can refuse two certificates with the same issuer and serial.
	serial := sha256.Sum256(public)
	template := &x509.Certificate{
		SerialNumber: new(big.Int).SetBytes(serial[:16]),
		Subject:      pkix.Name{CommonName: "vyos-client (self-signed, auto-generated)"},
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames:     []string{"localhost"},
		IPAddresses:  []net.IP{net.IPv4(127, 0, 0, 1), net.IPv6loopback},
	}
	setValidity(template)
	// Without a random source, ECDSA signs deterministically (RFC 6979).
	der, err := x509.CreateCertificate(nil, template, template, &key.PublicKey, key)
	if err != nil {
		return nil, fmt.Errorf("creating certificate: %w", err)
	}
	leaf, err := x509.ParseCertificate(der)
	if err != nil {
		return nil, fmt.Errorf("parsing certificate: %w", err)
	}
	return &tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key, Leaf: leaf}, nil
}

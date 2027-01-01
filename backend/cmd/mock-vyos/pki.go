package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"math/big"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
)

// pkiConfig returns example CAs and certificates. They are created on start,
// so that their expiry is always the same number of days away.
func pkiConfig(now time.Time) map[string]any {
	const day = 24 * time.Hour
	mockKey := map[string]any{"key": base64.StdEncoding.EncodeToString([]byte("not a real key"))}

	// A real one, so that it can sign certificates.
	rootCertificate, rootKey, err := pkigen.Generate(pkigen.Request{
		Kind: pkigen.CA, CommonName: "Example Root CA", Days: 3650, KeyType: pkigen.ECP256,
	}, nil, now)
	if err != nil {
		panic(err)
	}

	return map[string]any{
		"ca": map[string]any{
			"example-root": map[string]any{
				"description":    "Internal root CA",
				"certificate":    rootCertificate,
				"private":        map[string]any{"key": rootKey},
				"system-install": map[string]any{},
			},
			"example-old": map[string]any{
				"description": "Replaced by example-root",
				"certificate": mockCertificate("Example Old CA", true, now.Add(-40*day)),
				"revoke":      map[string]any{},
				"crl":         base64.StdEncoding.EncodeToString([]byte("not a real revocation list")),
			},
		},
		"certificate": map[string]any{
			"router": map[string]any{
				"description": "Web interface",
				"acme": map[string]any{
					"domain-name": []any{"router.example.com", "vpn.example.com"},
					"email":       "admin@example.com",
				},
			},
			"syslog": map[string]any{
				"description": "Encrypted logs",
				"certificate": mockCertificate("logs.example.com", false, now.Add(12*day)),
				"private":     mockKey,
			},
			"openconnect": map[string]any{
				"certificate": mockCertificate("vpn.example.com", false, now.Add(400*day)),
				"private":     mockKey,
			},
		},
		"key-pair": map[string]any{
			"office": map[string]any{"public": mockKey, "private": mockKey},
			"branch": map[string]any{"public": mockKey},
		},
		"dh": map[string]any{
			"dh2048": map[string]any{"parameters": base64.StdEncoding.EncodeToString([]byte("not real parameters"))},
		},
		"x509": map[string]any{
			"default": map[string]any{"country": "DE", "organization": "Example Ltd"},
		},
	}
}

// mockCertificate returns a self-signed certificate as VyOS stores it.
func mockCertificate(name string, isCA bool, notAfter time.Time) string {
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		panic(err)
	}
	template := &x509.Certificate{
		SerialNumber:          big.NewInt(1),
		Subject:               pkix.Name{CommonName: name},
		NotBefore:             notAfter.AddDate(-10, 0, 0),
		NotAfter:              notAfter,
		IsCA:                  isCA,
		BasicConstraintsValid: true,
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, public, private)
	if err != nil {
		panic(err)
	}
	return base64.StdEncoding.EncodeToString(der)
}

package pkigen_test

import (
	"bytes"
	"crypto/rand"
	"crypto/rsa"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
)

// blocks returns the kinds of the blocks of a PEM text and what is in them, as
// VyOS stores it.
func blocks(t *testing.T, text string) (kinds, contents []string) {
	t.Helper()
	rest := []byte(text)
	for {
		var block *pem.Block
		if block, rest = pem.Decode(rest); block == nil {
			break
		}
		kinds = append(kinds, block.Type)
		contents = append(contents, base64.StdEncoding.EncodeToString(block.Bytes))
	}
	if len(bytes.TrimSpace(rest)) > 0 {
		t.Errorf("%d bytes that are not PEM", len(rest))
	}
	return kinds, contents
}

func TestPEM_Chain(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	// The same name, but another key.
	impostor := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	sub := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Sub"}, root.issuer(t))
	leaf := generate(t, pkigen.Request{Kind: pkigen.Server, CommonName: "a"}, sub.issuer(t))
	selfSigned := generate(t, pkigen.Request{Kind: pkigen.Server, CommonName: "Root"}, nil)
	foreign := foreignCA(t, nil)
	belowForeign := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "b"}, foreign.issuer(t))

	cas := []string{"broken", "", impostor.certificate, foreign.certificate, root.certificate, sub.certificate}
	for name, tt := range map[string]struct {
		leaf  pair
		cas   []string
		chain []pair
	}{
		"below a second CA":      {leaf, cas, []pair{sub, root}},
		"self-signed":            {selfSigned, cas, nil},
		"CA not on the router":   {leaf, []string{root.certificate}, nil},
		"root not on the router": {leaf, []string{sub.certificate}, []pair{sub}},
		"CA without key IDs":     {belowForeign, cas, []pair{foreign}},
		"a CA itself":            {sub, cas, []pair{root}},
	} {
		text, err := pkigen.PEM(tt.leaf.certificate, tt.leaf.key, tt.cas)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		kinds, contents := blocks(t, text)
		wantKinds, want := []string{"CERTIFICATE"}, []string{tt.leaf.certificate}
		for _, ca := range tt.chain {
			wantKinds, want = append(wantKinds, "CERTIFICATE"), append(want, ca.certificate)
		}
		if !slices.Equal(kinds, append(wantKinds, "PRIVATE KEY")) || !slices.Equal(contents, append(want, tt.leaf.key)) {
			t.Errorf("%s: %v, or not the right ones", name, kinds)
		}
		if _, err := tls.X509KeyPair([]byte(text), []byte(text)); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// Of a renewed CA with the same key, both certificates fit.
func TestPEM_RenewedCA(t *testing.T) {
	old := foreignCA(t, nil)
	leaf := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "a"}, old.issuer(t))
	template := old.parse(t)
	template.NotAfter = template.NotAfter.Add(100 * day)
	renewed := pair{key: old.key}
	der, err := base64.StdEncoding.DecodeString(old.key)
	if err != nil {
		t.Fatal(err)
	}
	key, err := x509.ParseECPrivateKey(der)
	if err != nil {
		t.Fatal(err)
	}
	if der, err = x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key); err != nil {
		t.Fatal(err)
	}
	renewed.certificate = base64.StdEncoding.EncodeToString(der)
	for _, cas := range [][]string{{old.certificate, renewed.certificate}, {renewed.certificate, old.certificate}} {
		text, err := pkigen.PEM(leaf.certificate, leaf.key, cas)
		if err != nil {
			t.Fatal(err)
		}
		if _, contents := blocks(t, text); len(contents) != 3 || contents[1] != renewed.certificate {
			t.Errorf("%d blocks, want the newer CA in the middle", len(contents))
		}
	}
}

// openssl goes by the BEGIN line, which VyOS doesn't store.
func TestPEM_KeyFormats(t *testing.T) {
	ec := foreignCA(t, nil)
	rsaPair := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "a", KeyType: pkigen.RSA2048}, nil)
	der, err := base64.StdEncoding.DecodeString(rsaPair.key)
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := x509.ParsePKCS8PrivateKey(der)
	if err != nil {
		t.Fatal(err)
	}
	pkcs1 := base64.StdEncoding.EncodeToString(x509.MarshalPKCS1PrivateKey(parsed.(*rsa.PrivateKey)))
	// Made with: openssl genpkey -algorithm ed25519 | openssl pkcs8 -topk8 -passout pass:e2e
	const encrypted = "MIGjMF8GCSqGSIb3DQEFDTBSMDEGCSqGSIb3DQEFDDAkBBA/j8OnqqbSd2fWVhAjSuVAAgIIADAMBggqhkiG9w0CCQUAMB0GCWCGSAFlAwQBKgQQnv2U92DXjjUzPRkDhx9GzgRAiIpaVPAMJZu1DupXx5B0Ntz/GKLRwaHF2RLgDAaVI4ZLtMzCRoni/hAno9q7mEfua1VvbDOTAZjaGQFmVDC+bQ=="

	for name, tt := range map[string]struct{ certificate, key, want string }{
		"PKCS#8":    {rsaPair.certificate, rsaPair.key, "PRIVATE KEY"},
		"PKCS#1":    {rsaPair.certificate, pkcs1, "RSA PRIVATE KEY"},
		"SEC 1":     {ec.certificate, ec.key, "EC PRIVATE KEY"},
		"encrypted": {ec.certificate, encrypted, "ENCRYPTED PRIVATE KEY"},
	} {
		text, err := pkigen.PEM(tt.certificate, tt.key, nil)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		kinds, contents := blocks(t, text)
		if !slices.Equal(kinds, []string{"CERTIFICATE", tt.want}) || contents[1] != tt.key {
			t.Errorf("%s: %v, or another key", name, kinds)
		}
	}
}

func TestPEM_Refuses(t *testing.T) {
	a := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "a"}, nil)
	b := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "b"}, nil)
	for name, tt := range map[string]struct{ certificate, key, want string }{
		"no certificate":     {"", a.key, "no certificate"},
		"no key":             {a.certificate, "", "no private key"},
		"broken certificate": {"SECRET", a.key, "certificate can't be read"},
		"broken key":         {a.certificate, "SECRET", "private key can't be read"},
		"not a key":          {a.certificate, "AAAA", "private key can't be read"},
		"a certificate":      {a.certificate, a.certificate, "private key can't be read"},
		"key of another":     {a.certificate, b.key, "doesn't belong"},
	} {
		text, err := pkigen.PEM(tt.certificate, tt.key, nil)
		var inputError pkigen.InputError
		if !errors.As(err, &inputError) || !strings.Contains(err.Error(), tt.want) || strings.Contains(err.Error(), "SECRET") || text != "" {
			t.Errorf("%s: %v, want %q", name, err, tt.want)
		}
	}
}

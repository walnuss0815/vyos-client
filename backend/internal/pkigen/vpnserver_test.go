package pkigen_test

import (
	"crypto/sha256"
	"crypto/x509"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
)

func expectInputError(t *testing.T, name string, err error, want string) {
	t.Helper()
	var inputError pkigen.InputError
	if want == "" {
		if err != nil {
			t.Errorf("%s: %v", name, err)
		}
	} else if !errors.As(err, &inputError) || !strings.Contains(err.Error(), want) {
		t.Errorf("%s: %v, want %q", name, err, want)
	}
}

func TestParseVPNServer(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	sub := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Sub"}, root.issuer(t))
	below := func(ca pair, kind pkigen.Kind) pair {
		return generate(t, pkigen.Request{Kind: kind, CommonName: "vpn.example.com", Days: 10}, ca.issuer(t))
	}
	all := map[string]string{"broken": "SECRET", "root": root.certificate, "sub": sub.certificate}
	for name, tt := range map[string]struct {
		certificate string
		cas         map[string]string
		trusted     []string
		later       time.Duration
		want        string
	}{
		"below the root":           {certificate: below(root, pkigen.Server).certificate, cas: all, trusted: []string{"root"}},
		"clients with another CA":  {certificate: below(root, pkigen.Server).certificate, cas: all, trusted: []string{"sub"}},
		"below an intermediate CA": {certificate: below(sub, pkigen.Server).certificate, cas: all, trusted: []string{"sub", "root"}},
		"which the server lacks":   {certificate: below(sub, pkigen.Server).certificate, cas: all, trusted: []string{"root"}, want: "intermediate CA sub."},
		"without the root":         {certificate: below(sub, pkigen.Server).certificate, cas: map[string]string{"sub": sub.certificate}, trusted: []string{"sub"}, want: "root CA"},
		"self-signed":              {certificate: generate(t, pkigen.Request{Kind: pkigen.Server, CommonName: "a"}, nil).certificate, cas: all, want: "root CA"},
		"for a client":             {certificate: below(root, pkigen.Client).certificate, cas: all, want: "isn't marked as one for servers"},
		"without any usage":        {certificate: foreignCA(t, nil).certificate, cas: all, want: "isn't marked as one for servers"},
		"without a key usage":      {certificate: foreignCA(t, func(c *x509.Certificate) { c.ExtKeyUsage = []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth} }).certificate, cas: all, want: "isn't marked as one for servers"},
		"expired":                  {certificate: below(root, pkigen.Server).certificate, cas: all, later: 11 * day, want: "expired"},
		"unreadable":               {certificate: "SECRET", cas: all, want: "can't be read"},
		"not in the configuration": {certificate: "", cas: all, want: "can't be read"},
	} {
		server, err := pkigen.ParseVPNServer(tt.certificate, tt.cas, tt.trusted, nil, now.Add(tt.later))
		expectInputError(t, name, err, tt.want)
		if err == nil && server.RootCA != "root" {
			t.Errorf("%s: root CA = %q", name, server.RootCA)
		}
	}
}

func TestVPNServer_CheckClient(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	other := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Other"}, nil)
	sub := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Sub"}, other.issuer(t))
	below := func(ca pair, kind pkigen.Kind, name string) pair {
		return generate(t, pkigen.Request{Kind: kind, CommonName: name, Days: 10}, ca.issuer(t))
	}
	own := below(root, pkigen.Server, "vpn.example.com")
	alice := below(root, pkigen.Client, "alice")
	bob := below(other, pkigen.Client, "bob")
	carol := below(sub, pkigen.Client, "carol")
	anything := foreignCA(t, nil)
	cas := map[string]string{"root": root.certificate, "other": other.certificate, "sub": sub.certificate}
	fingerprint := func(p pair) string {
		return strings.TrimSuffix(strings.ReplaceAll(fmt.Sprintf("% X:", sha256.Sum256(p.parse(t).Raw)), " ", ":"), ":")
	}
	const encrypted = "MIGjMF8GCSqGSIb3DQEFDTBSMDEGCSqGSIb3DQEFDDAkBBA/j8OnqqbSd2fWVhAjSuVAAgIIADAMBggqhkiG9w0CCQUAMB0GCWCGSAFlAwQBKgQQnv2U92DXjjUzPRkDhx9GzgRAiIpaVPAMJZu1DupXx5B0Ntz/GKLRwaHF2RLgDAaVI4ZLtMzCRoni/hAno9q7mEfua1VvbDOTAZjaGQFmVDC+bQ=="

	for name, tt := range map[string]struct {
		trusted, fingerprints []string
		client                pair
		later                 time.Duration
		commonName, want      string
	}{
		"its CA":                        {trusted: []string{"root"}, client: alice, commonName: "alice"},
		"one of several CAs":            {trusted: []string{"root", "other"}, client: bob, commonName: "bob"},
		"the whole chain":               {trusted: []string{"other", "sub"}, client: carol, commonName: "carol"},
		"only the intermediate CA":      {trusted: []string{"sub"}, client: carol, want: "doesn't accept the CA"},
		"another CA":                    {trusted: []string{"root"}, client: bob, want: "doesn't accept the CA"},
		"its fingerprint":               {trusted: []string{"root"}, fingerprints: []string{"AB:CD", strings.ToLower(fingerprint(alice))}, client: alice, commonName: "alice"},
		"no CA, but the fingerprint":    {fingerprints: []string{fingerprint(bob)}, client: bob, commonName: "bob"},
		"another fingerprint":           {trusted: []string{"root"}, fingerprints: []string{fingerprint(bob)}, client: alice, want: "fingerprints"},
		"the certificate of the server": {trusted: []string{"root"}, client: own, want: "that of the server"},
		"one of another server":         {trusted: []string{"root"}, client: below(root, pkigen.Server, "b"), want: "isn't for clients"},
		"expired":                       {trusted: []string{"root"}, client: alice, later: 11 * day, want: "expired"},
		"no key":                        {trusted: []string{"root"}, client: pair{alice.certificate, ""}, want: "no private key"},
		"a key with a password":         {trusted: []string{"root"}, client: pair{alice.certificate, encrypted}, want: "has a password"},
		"a key that VyOS mislabels":     {client: anything, want: "PKCS#8"},
	} {
		server, err := pkigen.ParseVPNServer(own.certificate, cas, tt.trusted, tt.fingerprints, now)
		if err != nil {
			t.Fatal(err)
		}
		commonName, err := server.CheckClient(tt.client.certificate, tt.client.key, now.Add(tt.later))
		expectInputError(t, name, err, tt.want)
		if commonName != tt.commonName {
			t.Errorf("%s: common name = %q", name, commonName)
		}
	}
}

// Without any usage, a certificate may do everything.
func TestVPNServer_ClientWithoutUsage(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	own := generate(t, pkigen.Request{Kind: pkigen.Server, CommonName: "a"}, root.issuer(t))
	server, err := pkigen.ParseVPNServer(own.certificate, map[string]string{"root": root.certificate}, nil, nil, now)
	if err != nil {
		t.Fatal(err)
	}
	client := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "b"}, nil)
	if len(client.parse(t).ExtKeyUsage) != 0 {
		t.Fatal("this test needs a certificate without a usage")
	}
	_, err = server.CheckClient(client.certificate, client.key, now)
	expectInputError(t, "without a usage", err, "")
}

package pkigen_test

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"errors"
	"math/big"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
)

var now = time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)

const day = 24 * time.Hour

// pair is a certificate and its key as VyOS stores them.
type pair struct{ certificate, key string }

func generate(t *testing.T, request pkigen.Request, issuer *pkigen.Issuer) pair {
	t.Helper()
	if request.Days == 0 {
		request.Days = 365
	}
	if request.KeyType == "" {
		request.KeyType = pkigen.ECP256
	}
	certificate, key, err := pkigen.Generate(request, issuer, now)
	if err != nil {
		t.Fatal(err)
	}
	return pair{certificate, key}
}

func (p pair) parse(t *testing.T) *x509.Certificate {
	t.Helper()
	der, err := base64.StdEncoding.DecodeString(p.certificate)
	if err != nil {
		t.Fatal(err)
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	return cert
}

func (p pair) issuer(t *testing.T) *pkigen.Issuer {
	t.Helper()
	issuer, err := pkigen.ParseIssuer(p.certificate, p.key, now)
	if err != nil {
		t.Fatal(err)
	}
	return issuer
}

func verify(t *testing.T, leaf, root pair, usage x509.ExtKeyUsage, name string, between ...pair) error {
	t.Helper()
	options := x509.VerifyOptions{
		Roots: x509.NewCertPool(), Intermediates: x509.NewCertPool(),
		CurrentTime: now, KeyUsages: []x509.ExtKeyUsage{usage}, DNSName: name,
	}
	options.Roots.AddCert(root.parse(t))
	for _, p := range between {
		options.Intermediates.AddCert(p.parse(t))
	}
	_, err := leaf.parse(t).Verify(options)
	return err
}

func TestGenerate_Chains(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	sub := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Sub"}, root.issuer(t))
	server := generate(t, pkigen.Request{
		Kind: pkigen.Server, CommonName: "vpn.example.com",
		AltNames: []string{"vpn.example.com", "*.lan.example.com", "192.0.2.1", "2001:db8::1"},
	}, sub.issuer(t))
	client := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "Phone"}, root.issuer(t))

	for _, name := range []string{"vpn.example.com", "a.lan.example.com", "192.0.2.1", "2001:db8::1"} {
		if err := verify(t, server, root, x509.ExtKeyUsageServerAuth, name, sub); err != nil {
			t.Errorf("server as %s: %v", name, err)
		}
	}
	if err := verify(t, client, root, x509.ExtKeyUsageClientAuth, ""); err != nil {
		t.Errorf("client: %v", err)
	}
	if verify(t, server, root, x509.ExtKeyUsageClientAuth, "", sub) == nil || verify(t, client, root, x509.ExtKeyUsageServerAuth, "") == nil {
		t.Error("a certificate is valid for the other purpose")
	}
	for name, p := range map[string]pair{"root": root, "sub": sub, "server": server, "client": client} {
		cert := p.parse(t)
		isCA := name == "root" || name == "sub"
		usage := x509.KeyUsageDigitalSignature
		if isCA {
			usage = x509.KeyUsageCertSign | x509.KeyUsageCRLSign
		}
		if cert.IsCA != isCA || !cert.BasicConstraintsValid || cert.KeyUsage != usage {
			t.Errorf("%s: IsCA = %v, KeyUsage = %v", name, cert.IsCA, cert.KeyUsage)
		}
		if cert.SerialNumber.BitLen() < 100 {
			t.Errorf("%s: serial %v is short", name, cert.SerialNumber)
		}
	}
}

func TestGenerate_SelfSigned(t *testing.T) {
	p := generate(t, pkigen.Request{Kind: pkigen.Server, CommonName: "router", AltNames: []string{"router"}}, nil)
	if err := verify(t, p, p, x509.ExtKeyUsageServerAuth, "router"); err != nil {
		t.Error(err)
	}
	if p.parse(t).IsCA {
		t.Error("it could sign others")
	}
}

func TestGenerate_Keys(t *testing.T) {
	for keyType, want := range map[pkigen.KeyType]int{pkigen.ECP256: 256, pkigen.RSA2048: 2048, pkigen.RSA4096: 4096} {
		p := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "x", KeyType: keyType}, nil)
		der, err := base64.StdEncoding.DecodeString(p.key)
		if err != nil {
			t.Fatal(err)
		}
		key, err := x509.ParsePKCS8PrivateKey(der)
		if err != nil {
			t.Fatal(err)
		}
		bits, matches := 0, false
		switch key := key.(type) {
		case *rsa.PrivateKey:
			bits, matches = key.N.BitLen(), key.PublicKey.Equal(p.parse(t).PublicKey)
		case *ecdsa.PrivateKey:
			bits, matches = key.Curve.Params().BitSize, key.PublicKey.Equal(p.parse(t).PublicKey)
		}
		if bits != want || !matches {
			t.Errorf("%s: %d bits, matches = %v", keyType, bits, matches)
		}
	}
}

func TestGenerate_Validity(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root", Days: 100}, nil)
	short := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "a", Days: 99}, root.issuer(t)).parse(t)
	long := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "b", Days: 101}, root.issuer(t)).parse(t)
	if got := short.NotAfter.Sub(short.NotBefore) + time.Second; got != 99*day {
		t.Errorf("valid for %v, want 99 days", got)
	}
	if short.NotBefore.After(now) {
		t.Errorf("valid from %v, after now", short.NotBefore)
	}
	if !long.NotAfter.Equal(root.parse(t).NotAfter) {
		t.Errorf("expires %v, the CA %v", long.NotAfter, root.parse(t).NotAfter)
	}
}

func TestGenerate_ChecksInput(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	sub := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Sub"}, root.issuer(t))
	valid := pkigen.Request{Kind: pkigen.Server, CommonName: "a", Days: 1, KeyType: pkigen.ECP256}
	for name, tt := range map[string]struct {
		change func(*pkigen.Request)
		issuer pair
		want   string
	}{
		"kind":            {func(r *pkigen.Request) { r.Kind = "other" }, pair{}, "kind"},
		"key type":        {func(r *pkigen.Request) { r.KeyType = "rsa-1024" }, pair{}, "key type"},
		"no name":         {func(r *pkigen.Request) { r.CommonName = " " }, pair{}, "common name"},
		"long name":       {func(r *pkigen.Request) { r.CommonName = strings.Repeat("ä", 33) }, pair{}, "common name"},
		"control in name": {func(r *pkigen.Request) { r.CommonName = "a\nb" }, pair{}, "common name"},
		"no days":         {func(r *pkigen.Request) { r.Days = 0 }, pair{}, "days"},
		"negative days":   {func(r *pkigen.Request) { r.Days = -1 }, pair{}, "days"},
		"too many days":   {func(r *pkigen.Request) { r.Days = 36501 }, pair{}, "days"},
		"address range":   {func(r *pkigen.Request) { r.AltNames = []string{"192.0.2.0/24"} }, pair{}, "192.0.2.0/24"},
		"broken address":  {func(r *pkigen.Request) { r.AltNames = []string{"192.0.2.300"} }, pair{}, "192.0.2.300"},
		"space":           {func(r *pkigen.Request) { r.AltNames = []string{"a b"} }, pair{}, "a b"},
		"umlaut":          {func(r *pkigen.Request) { r.AltNames = []string{"müller.example"} }, pair{}, "müller.example"},
		"inner wildcard":  {func(r *pkigen.Request) { r.AltNames = []string{"a.*.example"} }, pair{}, "a.*.example"},
		"empty label":     {func(r *pkigen.Request) { r.AltNames = []string{"a..b"} }, pair{}, "a..b"},
		"names of a CA":   {func(r *pkigen.Request) { r.Kind, r.AltNames = pkigen.CA, []string{"a"} }, pair{}, "alternative names"},
		"name of its CA":  {func(r *pkigen.Request) { r.CommonName = "Root" }, root, "another common name"},
		"CA below a CA that only signs certificates": {func(r *pkigen.Request) { r.Kind = pkigen.CA }, sub, "no other CAs"},
	} {
		request := valid
		tt.change(&request)
		var issuer *pkigen.Issuer
		if tt.issuer.key != "" {
			issuer = tt.issuer.issuer(t)
		}
		certificate, key, err := pkigen.Generate(request, issuer, now)
		var inputError pkigen.InputError
		if !errors.As(err, &inputError) || !strings.Contains(err.Error(), tt.want) || certificate != "" || key != "" {
			t.Errorf("%s: %v, want an input error with %q", name, err, tt.want)
		}
	}
}

// foreignCA is a CA that somebody made elsewhere, without the extensions that
// are optional.
func foreignCA(t *testing.T, change func(*x509.Certificate)) pair {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "Foreign", Organization: []string{"Example"}},
		NotBefore: now.Add(-day), NotAfter: now.Add(10 * day), IsCA: true, BasicConstraintsValid: true,
	}
	if change != nil {
		change(template)
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	sec1, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	encode := base64.StdEncoding.EncodeToString
	return pair{encode(der), encode(sec1)}
}

func TestParseIssuer(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	leaf := generate(t, pkigen.Request{Kind: pkigen.Server, CommonName: "a"}, nil)
	expired := foreignCA(t, func(c *x509.Certificate) { c.NotAfter = now.Add(-time.Second) })
	noSigning := foreignCA(t, func(c *x509.Certificate) { c.KeyUsage = x509.KeyUsageDigitalSignature })
	for name, tt := range map[string]struct {
		certificate, key string
		want             string
	}{
		"no certificate":     {"", root.key, "no certificate"},
		"broken certificate": {"SECRET", root.key, "certificate can't be read"},
		"no key":             {root.certificate, "", "no private key"},
		"broken key":         {root.certificate, "SECRET", "key can't be read"},
		"other key":          {root.certificate, leaf.key, "doesn't belong"},
		"no CA":              {leaf.certificate, leaf.key, "not a CA"},
		"no signing":         {noSigning.certificate, noSigning.key, "not a CA"},
		"expired":            {expired.certificate, expired.key, "expired"},
	} {
		_, err := pkigen.ParseIssuer(tt.certificate, tt.key, now)
		if err == nil || !strings.Contains(err.Error(), tt.want) || strings.Contains(err.Error(), "SECRET") {
			t.Errorf("%s: %v, want %q", name, err, tt.want)
		}
	}
}

func TestGenerate_BelowAForeignCA(t *testing.T) {
	ca := foreignCA(t, nil)
	leaf := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "a"}, ca.issuer(t))
	if err := verify(t, leaf, ca, x509.ExtKeyUsageClientAuth, ""); err != nil {
		t.Error(err)
	}
}

func parseCRL(t *testing.T, crl string) *x509.RevocationList {
	t.Helper()
	der, err := base64.StdEncoding.DecodeString(crl)
	if err != nil {
		t.Fatal(err)
	}
	list, err := x509.ParseRevocationList(der)
	if err != nil {
		t.Fatal(err)
	}
	return list
}

func serials(list *x509.RevocationList) []string {
	var out []string
	for _, entry := range list.RevokedCertificateEntries {
		out = append(out, entry.SerialNumber.String())
	}
	slices.Sort(out)
	return out
}

func sameSerials(list *x509.RevocationList, want ...*x509.Certificate) bool {
	var all []string
	for _, cert := range want {
		all = append(all, cert.SerialNumber.String())
	}
	slices.Sort(all)
	return slices.Equal(serials(list), all)
}

func TestRevocationList(t *testing.T) {
	for name, root := range map[string]pair{
		"own":     generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil),
		"foreign": foreignCA(t, nil),
	} {
		t.Run(name, func(t *testing.T) {
			issuer := root.issuer(t)
			other := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Other"}, nil)
			sub := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Sub"}, issuer)
			a := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "a"}, issuer)
			b := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "b"}, issuer)
			foreign := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "c"}, other.issuer(t))

			entries := []pkigen.Certificate{
				{Name: "root", Certificate: root.certificate, Revoked: true},
				{Name: "sub", Certificate: sub.certificate, Revoked: true},
				{Name: "a", Certificate: a.certificate, Revoked: true},
				{Name: "b", Certificate: b.certificate},
				{Name: "c", Certificate: foreign.certificate, Revoked: true},
				{Name: "acme", Revoked: true},
			}
			first, replaces, err := issuer.RevocationList(entries, nil, now)
			if err != nil || len(replaces) != 0 {
				t.Fatalf("replaces %d, %v", len(replaces), err)
			}
			list := parseCRL(t, first)
			if !sameSerials(list, sub.parse(t), a.parse(t)) {
				t.Errorf("revoked = %v", serials(list))
			}
			signer := root.parse(t)
			if err := signer.CheckSignature(list.SignatureAlgorithm, list.RawTBSRevocationList, list.Signature); err != nil {
				t.Error(err)
			}
			// Nobody renews it, and services refuse everyone once it has expired.
			if !list.NextUpdate.Equal(signer.NotAfter) {
				t.Errorf("valid until %v, the CA until %v", list.NextUpdate, signer.NotAfter)
			}

			// Later: a is deleted, b is revoked, and the mark of sub is gone.
			otherList, _, err := other.issuer(t).RevocationList(entries[4:5], nil, now)
			if err != nil {
				t.Fatal(err)
			}
			later := now.Add(day)
			second, replaces, err := issuer.RevocationList([]pkigen.Certificate{
				{Name: "sub", Certificate: sub.certificate},
				{Name: "b", Certificate: b.certificate, Revoked: true},
			}, []string{otherList, first, "broken"}, later)
			if err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(replaces, []string{first}) {
				t.Errorf("replaces %d lists, want only the one of the same CA", len(replaces))
			}
			newer := parseCRL(t, second)
			if !sameSerials(newer, a.parse(t), b.parse(t)) {
				t.Errorf("revoked = %v", serials(newer))
			}
			for _, entry := range newer.RevokedCertificateEntries {
				if entry.SerialNumber.Cmp(a.parse(t).SerialNumber) == 0 && !entry.RevocationTime.Equal(now) {
					t.Errorf("the date of an older revocation is %v", entry.RevocationTime)
				}
			}
			if newer.Number.Cmp(list.Number) <= 0 {
				t.Errorf("number %v after %v", newer.Number, list.Number)
			}
		})
	}
}

func TestRevocationList_NothingRevoked(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	leaf := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "a"}, root.issuer(t))
	_, _, err := root.issuer(t).RevocationList([]pkigen.Certificate{{Name: "a", Certificate: leaf.certificate}}, nil, now)
	if !errors.Is(err, pkigen.ErrNothingRevoked) {
		t.Errorf("error = %v", err)
	}
}

// Otherwise the list would lack it without a word.
func TestRevocationList_UnreadableCertificate(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	_, _, err := root.issuer(t).RevocationList([]pkigen.Certificate{{Name: "broken", Certificate: "AAAA", Revoked: true}}, nil, now)
	var inputError pkigen.InputError
	if !errors.As(err, &inputError) || !strings.Contains(err.Error(), "broken") {
		t.Errorf("error = %v", err)
	}
}

func TestRevocationList_NotAllowed(t *testing.T) {
	ca := foreignCA(t, func(c *x509.Certificate) { c.KeyUsage = x509.KeyUsageCertSign })
	_, _, err := ca.issuer(t).RevocationList(nil, nil, now)
	var inputError pkigen.InputError
	if !errors.As(err, &inputError) || !strings.Contains(err.Error(), "revocation lists") {
		t.Errorf("error = %v", err)
	}
}

func TestIssuersOf(t *testing.T) {
	root := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Root"}, nil)
	other := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Other"}, nil)
	sub := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Sub"}, root.issuer(t))
	got := pkigen.IssuersOf(map[string]string{
		"root": root.certificate, "other": other.certificate, "sub": sub.certificate,
		"copy": root.certificate, "empty": "", "broken": "x",
	})
	want := map[string][]string{"sub": {"root", "copy"}}
	if len(got) != len(want) {
		t.Errorf("got %v, want %v", got, want)
	}
	for name, issuers := range want {
		slices.Sort(issuers)
		if !slices.Equal(got[name], issuers) {
			t.Errorf("%s: got %v, want %v", name, got[name], issuers)
		}
	}
}

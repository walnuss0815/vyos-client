package pkigen_test

import (
	"crypto/x509"
	"slices"
	"testing"

	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
)

func TestServerNames(t *testing.T) {
	certificate := generate(t, pkigen.Request{
		Kind: pkigen.Server, CommonName: "router.example.com",
		AltNames: []string{"vpn.example.com", "*.example.net", "192.0.2.1", "2001:db8::1"},
	}, nil).certificate
	names, err := pkigen.ParseServerNames(certificate, now)
	if err != nil {
		t.Fatal(err)
	}
	if got := names.Identities(); !slices.Equal(got, []string{"vpn.example.com", "*.example.net", "192.0.2.1", "2001:db8::1"}) {
		t.Errorf("identities = %v", got)
	}
	if got := names.Addresses(); !slices.Equal(got, []string{"vpn.example.com", "*.example.net", "router.example.com"}) {
		t.Errorf("addresses = %v", got)
	}
	for name, want := range map[string]struct{ identity, address bool }{
		"vpn.example.com":    {true, true},
		"VPN.Example.com":    {true, true},
		"router.example.com": {false, true},
		"*.example.net":      {true, true},
		"a.example.net":      {false, true},
		"a.b.example.net":    {false, false},
		"example.net":        {false, false},
		"192.0.2.1":          {true, false},
		"2001:DB8:0::1":      {true, false},
		"192.0.2.2":          {false, false},
		"router.home":        {false, false},
		"":                   {false, false},
	} {
		if got := names.HasIdentity(name); got != want.identity {
			t.Errorf("identity %q = %v", name, got)
		}
		if got := names.HasAddress(name); got != want.address {
			t.Errorf("address %q = %v", name, got)
		}
	}

	// The way to make Windows accept an IP address.
	names = &pkigen.ServerNames{DNS: []string{"192.0.2.1"}}
	if !names.HasAddress("192.0.2.1") {
		t.Error("an IP address as a DNS name doesn't count")
	}
}

func TestParseServerNames_Refuses(t *testing.T) {
	client := generate(t, pkigen.Request{Kind: pkigen.Client, CommonName: "a", AltNames: []string{"a.example"}}, nil)
	anything := foreignCA(t, func(c *x509.Certificate) { c.DNSNames = []string{"a.example"} })
	for name, tt := range map[string]struct{ certificate, want string }{
		"unreadable":   {"SECRET", "can't be read"},
		"for clients":  {client.certificate, "isn't marked as one for servers"},
		"for anything": {anything.certificate, "isn't marked as one for servers"},
	} {
		_, err := pkigen.ParseServerNames(tt.certificate, now)
		expectInputError(t, name, err, tt.want)
	}
}

func TestParseServerNames_Expired(t *testing.T) {
	certificate := generate(t, pkigen.Request{Kind: pkigen.Server, CommonName: "a", Days: 10}, nil).certificate
	_, err := pkigen.ParseServerNames(certificate, now.Add(9*day))
	expectInputError(t, "still valid", err, "")
	_, err = pkigen.ParseServerNames(certificate, now.Add(11*day))
	expectInputError(t, "expired", err, "has expired")
}

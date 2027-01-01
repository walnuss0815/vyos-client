package pkigen_test

import (
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"testing"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/pkigen"
)

func TestCheckTrust(t *testing.T) {
	// A CA that was renewed with the same key, and one that only has the same name.
	office := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Office", Days: 10}, nil)
	der, err := base64.StdEncoding.DecodeString(office.key)
	if err != nil {
		t.Fatal(err)
	}
	key, err := x509.ParsePKCS8PrivateKey(der)
	if err != nil {
		t.Fatal(err)
	}
	template := office.parse(t)
	template.NotAfter = now.Add(100 * day)
	renewedDER, err := x509.CreateCertificate(rand.Reader, template, template, template.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	renewed := base64.StdEncoding.EncodeToString(renewedDER)
	impostor := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Office"}, nil)
	sub := generate(t, pkigen.Request{Kind: pkigen.CA, CommonName: "Sub", Days: 10}, office.issuer(t))
	vpn := generate(t, pkigen.Request{Kind: pkigen.Server, CommonName: "a", Days: 10}, office.issuer(t))
	cas := map[string]string{
		"broken": "SECRET", "new": renewed, "old": office.certificate, "other": impostor.certificate, "sub": sub.certificate,
	}
	for name, tt := range map[string]struct {
		chosen []string
		later  time.Duration
		want   string
	}{
		"the old one":                 {chosen: []string{"old"}},
		"the new one":                 {chosen: []string{"new"}},
		"above another one":           {chosen: []string{"sub"}},
		"none":                        {want: "new or old."},
		"one that doesn't exist":      {chosen: []string{"gone", "broken"}, want: "new or old."},
		"only the same name":          {chosen: []string{"other"}, want: "new or old."},
		"the old one, once it's over": {chosen: []string{"old"}, later: 11 * day, want: ": new."},
		"the new one, later":          {chosen: []string{"new"}, later: 11 * day},
	} {
		expectInputError(t, name, pkigen.CheckTrust(vpn.certificate, cas, tt.chosen, now.Add(tt.later)), tt.want)
	}
}

package pkigen

import (
	"crypto/x509"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"
)

// CheckTrust returns an error if a device that gets the chosen CAs, and those
// above them, doesn't trust the certificate. cas has all CAs by their name. If
// none of them signed it, the device can know that CA itself.
func CheckTrust(certificate string, cas map[string]string, chosen []string, now time.Time) error {
	cert, err := parseCertificate(certificate)
	if err != nil {
		return InputError("The certificate of the router can't be read from the configuration.")
	}
	valid := map[string]*x509.Certificate{}
	for name, text := range cas {
		if ca, err := parseCertificate(text); err == nil && !now.After(ca.NotAfter) {
			valid[name] = ca
		}
	}
	// A CA that was renewed can be there twice, and both signed it.
	signers := func(cert *x509.Certificate) []string {
		var names []string
		for _, name := range slices.Sorted(maps.Keys(valid)) {
			if isSignedBy(cert, valid[name]) {
				names = append(names, name)
			}
		}
		return names
	}
	issuers := signers(cert)
	if len(issuers) == 0 {
		if isSignedBy(cert, cert) {
			return InputError("The certificate of the router is self-signed, so Apple devices don't trust it. Use one from a CA under PKI.")
		}
		return nil
	}

	included := slices.Clone(chosen)
	for i := 0; i < len(included); i++ {
		if slices.Contains(issuers, included[i]) {
			return nil
		}
		if ca := valid[included[i]]; ca != nil {
			for _, name := range signers(ca) {
				if !slices.Contains(included, name) {
					included = append(included, name)
				}
			}
		}
	}
	return InputError(fmt.Sprintf("Apple devices don't trust the router, because the profile lacks the CA that signed its certificate. Add that to the CA certificates of the connection and commit that: %s.", strings.Join(issuers, " or ")))
}

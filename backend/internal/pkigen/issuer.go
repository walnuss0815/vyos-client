package pkigen

import (
	"bytes"
	"crypto"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"time"
)

// ErrNothingRevoked means that a revocation list would be empty, which VyOS
// rejects.
var ErrNothingRevoked = errors.New("no certificate of this CA is marked as revoked")

// Issuer is a CA with its key.
type Issuer struct {
	cert *x509.Certificate
	key  crypto.Signer
}

// ParseIssuer reads a CA and its key as VyOS stores them. Its error says why
// the CA can't sign anything.
func ParseIssuer(certificate, privateKey string, now time.Time) (*Issuer, error) {
	if certificate == "" {
		return nil, InputError("It has no certificate.")
	}
	cert, err := parseCertificate(certificate)
	if err != nil {
		return nil, InputError("Its certificate can't be read.")
	}
	// Without a key usage, it may do everything.
	if !cert.BasicConstraintsValid || !cert.IsCA || (cert.KeyUsage != 0 && cert.KeyUsage&x509.KeyUsageCertSign == 0) {
		return nil, InputError("It is not a CA that may sign certificates.")
	}
	if now.After(cert.NotAfter) {
		return nil, InputError("It has expired.")
	}
	if privateKey == "" {
		return nil, InputError("It has no private key on the router.")
	}
	key := parseKey(privateKey)
	if key == nil {
		return nil, InputError("Its private key can't be read.")
	}
	if public, ok := key.Public().(interface{ Equal(crypto.PublicKey) bool }); !ok || !public.Equal(cert.PublicKey) {
		return nil, InputError("Its private key doesn't belong to its certificate.")
	}
	return &Issuer{cert: cert, key: key}, nil
}

// SignsCAs reports whether the CA may sign other CAs.
func (i *Issuer) SignsCAs() bool { return !i.cert.MaxPathLenZero }

func parseCertificate(text string) (*x509.Certificate, error) {
	der, err := base64.StdEncoding.DecodeString(text)
	if err != nil {
		return nil, err
	}
	return x509.ParseCertificate(der)
}

// parseKey reads the formats that VyOS accepts.
func parseKey(text string) crypto.Signer {
	der, err := base64.StdEncoding.DecodeString(text)
	if err != nil {
		return nil
	}
	if key, err := x509.ParsePKCS8PrivateKey(der); err == nil {
		signer, _ := key.(crypto.Signer)
		return signer
	}
	if key, err := x509.ParseECPrivateKey(der); err == nil {
		return key
	}
	return nil
}

// Certificate is an entry of the PKI, also a CA.
type Certificate struct {
	Name string
	// Certificate is empty if it isn't in the configuration of VyOS.
	Certificate string
	Revoked     bool
}

// RevocationList returns a list of the revoked certificates that the issuer
// has signed, and which of the previous lists it replaces: those of the same
// issuer. It takes over what they say about certificates that are no longer in
// the PKI. Otherwise, deleting a revoked certificate would make it valid again.
// With ErrNothingRevoked, it still says which previous lists are of the issuer.
func (i *Issuer) RevocationList(certificates []Certificate, previous []string, now time.Time) (crl string, replaces []string, err error) {
	// CreateRevocationList wants both, but they are optional in a CA.
	issuer := *i.cert
	if issuer.KeyUsage == 0 {
		issuer.KeyUsage = x509.KeyUsageCRLSign
	}
	if issuer.KeyUsage&x509.KeyUsageCRLSign == 0 {
		return "", nil, InputError("This CA may not sign revocation lists.")
	}
	if len(issuer.SubjectKeyId) == 0 {
		id := sha256.Sum256(issuer.RawSubjectPublicKeyInfo)
		issuer.SubjectKeyId = id[:20]
	}

	revoked := map[string]x509.RevocationListEntry{}
	valid := map[string]bool{}
	for _, c := range certificates {
		if c.Certificate == "" {
			continue
		}
		cert, err := parseCertificate(c.Certificate)
		if err != nil && c.Revoked {
			return "", nil, InputError(fmt.Sprintf("The certificate %s is marked as revoked, but can't be read.", c.Name))
		}
		if err != nil || !i.hasSigned(cert) {
			continue
		}
		serial := cert.SerialNumber.String()
		if c.Revoked {
			revoked[serial] = x509.RevocationListEntry{SerialNumber: cert.SerialNumber, RevocationTime: now}
		} else {
			valid[serial] = true
		}
	}
	for _, text := range previous {
		der, err := base64.StdEncoding.DecodeString(text)
		if err != nil {
			continue
		}
		list, err := x509.ParseRevocationList(der)
		if err != nil || !bytes.Equal(list.RawIssuer, issuer.RawSubject) || list.CheckSignatureFrom(&issuer) != nil {
			continue
		}
		replaces = append(replaces, text)
		for _, old := range list.RevokedCertificateEntries {
			serial := old.SerialNumber.String()
			if _, marked := revoked[serial]; marked || !valid[serial] {
				revoked[serial] = x509.RevocationListEntry{
					SerialNumber: old.SerialNumber, RevocationTime: old.RevocationTime, ReasonCode: old.ReasonCode,
				}
			}
		}
	}
	if len(revoked) == 0 {
		return "", replaces, ErrNothingRevoked
	}

	template := &x509.RevocationList{
		Number:     big.NewInt(now.UnixMicro()),
		ThisUpdate: now.Add(-backdate),
		// Nobody renews it, and with an expired list, OpenVPN refuses everyone.
		NextUpdate: issuer.NotAfter,
	}
	for _, entry := range revoked {
		template.RevokedCertificateEntries = append(template.RevokedCertificateEntries, entry)
	}
	slices.SortFunc(template.RevokedCertificateEntries, func(a, b x509.RevocationListEntry) int {
		return a.SerialNumber.Cmp(b.SerialNumber)
	})
	der, err := x509.CreateRevocationList(rand.Reader, template, &issuer, i.key)
	if err != nil {
		return "", nil, fmt.Errorf("creating the revocation list: %w", err)
	}
	return base64.StdEncoding.EncodeToString(der), replaces, nil
}

// hasSigned goes by names and key IDs, because Go refuses to check old
// signatures (SHA-1), and a revoked certificate must not be left out.
func (i *Issuer) hasSigned(cert *x509.Certificate) bool { return signedBy(cert, i.cert) }

func signedBy(cert, issuer *x509.Certificate) bool {
	sameKey := len(cert.AuthorityKeyId) == 0 || len(issuer.SubjectKeyId) == 0 ||
		bytes.Equal(cert.AuthorityKeyId, issuer.SubjectKeyId)
	return sameKey && bytes.Equal(cert.RawIssuer, issuer.RawSubject) && !cert.Equal(issuer)
}

// IssuersOf returns, for each certificate that isn't self-signed, the names of
// the others that are its issuer. Unreadable ones are left out.
func IssuersOf(certificates map[string]string) map[string][]string {
	parsed := map[string]*x509.Certificate{}
	for name, text := range certificates {
		if cert, err := parseCertificate(text); err == nil {
			parsed[name] = cert
		}
	}
	issuers := map[string][]string{}
	for name, cert := range parsed {
		if bytes.Equal(cert.RawIssuer, cert.RawSubject) {
			continue
		}
		for other, candidate := range parsed {
			if signedBy(cert, candidate) {
				issuers[name] = append(issuers[name], other)
			}
		}
		slices.Sort(issuers[name])
	}
	return issuers
}

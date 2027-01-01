package pkigen

import (
	"bytes"
	"crypto"
	"crypto/x509"
	"encoding/asn1"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"slices"
)

// PEM returns a certificate as a file for other programs: the certificate, the
// CAs above it as far as they are in cas, and its private key, all as VyOS
// stores them. A key with a password stays encrypted. The error says why there
// is no file.
func PEM(certificate, privateKey string, cas []string) (string, error) {
	if certificate == "" {
		return "", InputError("It has no certificate.")
	}
	if privateKey == "" {
		return "", InputError("It has no private key on the router.")
	}
	cert, err := parseCertificate(certificate)
	if err != nil {
		return "", InputError("Its certificate can't be read.")
	}
	der, err := base64.StdEncoding.DecodeString(privateKey)
	kind := keyKind(der)
	if err != nil || kind == "" {
		return "", InputError("Its private key can't be read.")
	}
	// Go doesn't know all keys that VyOS accepts, and those with a password
	// can't be compared.
	if key := parseKey(privateKey); key != nil {
		if public, ok := key.Public().(interface{ Equal(crypto.PublicKey) bool }); !ok || !public.Equal(cert.PublicKey) {
			return "", InputError("Its private key doesn't belong to its certificate.")
		}
	}

	var out bytes.Buffer
	for _, c := range chain(cert, cas) {
		out.Write(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: c.Raw}))
	}
	out.Write(pem.EncodeToMemory(&pem.Block{Type: kind, Bytes: der}))
	return out.String(), nil
}

// chain returns the certificate and the CAs above it, up to the root.
func chain(cert *x509.Certificate, stored []string) []*x509.Certificate {
	var cas []*x509.Certificate
	for _, text := range stored {
		if ca, err := parseCertificate(text); err == nil {
			cas = append(cas, ca)
		}
	}
	// Both certificates of a CA that was renewed with the same key fit.
	slices.SortFunc(cas, func(a, b *x509.Certificate) int { return b.NotAfter.Compare(a.NotAfter) })

	out := []*x509.Certificate{cert}
	for !isSignedBy(cert, cert) {
		next := slices.IndexFunc(cas, func(ca *x509.Certificate) bool {
			return isSignedBy(cert, ca) && !slices.ContainsFunc(out, ca.Equal)
		})
		if next < 0 {
			break
		}
		cert = cas[next]
		out = append(out, cert)
	}
	return out
}

func isSignedBy(cert, ca *x509.Certificate) bool {
	if !bytes.Equal(cert.RawIssuer, ca.RawSubject) {
		return false
	}
	err := ca.CheckSignature(cert.SignatureAlgorithm, cert.RawTBSCertificate, cert.Signature)
	// Go refuses to check old signatures (SHA-1). Then the name has to do.
	var tooOld x509.InsecureAlgorithmError
	return err == nil || errors.As(err, &tooOld)
}

// keyKind returns what the BEGIN line of a private key has to say, which VyOS
// doesn't store, or "" if it isn't one.
func keyKind(der []byte) string {
	var fields []asn1.RawValue
	if rest, err := asn1.Unmarshal(der, &fields); err != nil || len(rest) > 0 || len(fields) < 2 {
		return ""
	}
	switch first, second := fields[0].Tag, fields[1].Tag; {
	case first == asn1.TagSequence && second == asn1.TagOctetString:
		return "ENCRYPTED PRIVATE KEY"
	case first == asn1.TagInteger && second == asn1.TagSequence:
		return "PRIVATE KEY"
	case first == asn1.TagInteger && second == asn1.TagOctetString:
		return "EC PRIVATE KEY"
	case first == asn1.TagInteger && second == asn1.TagInteger:
		return "RSA PRIVATE KEY"
	}
	return ""
}

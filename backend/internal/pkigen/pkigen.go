// Package pkigen creates certificates, their keys and revocation lists, in the
// form in which VyOS stores them: base64 without the BEGIN and END lines. Its
// errors never contain any part of a key.
package pkigen

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"fmt"
	"net"
	"regexp"
	"strings"
	"time"
	"unicode"
)

// Kind is what a certificate is for.
type Kind string

// The kinds of certificates.
const (
	CA     Kind = "ca"
	Server Kind = "server"
	Client Kind = "client"
)

// KeyType is the algorithm and size of a key.
type KeyType string

// The types of keys.
const (
	ECP256  KeyType = "ec-p256"
	RSA2048 KeyType = "rsa-2048"
	RSA4096 KeyType = "rsa-4096"
)

const (
	maxDays = 36500
	// maxCommonName is the limit of X.509. OpenSSL and VyOS count bytes.
	maxCommonName = 64
	maxAltNames   = 100
	// backdate is for devices whose clock is a bit slow.
	backdate = time.Hour
)

// InputError is an error that the user can fix, with a text for them.
type InputError string

func (e InputError) Error() string { return string(e) }

// Request describes a new certificate.
type Request struct {
	Kind       Kind
	CommonName string
	// AltNames are DNS names and IP addresses. A CA has none.
	AltNames []string
	Days     int
	KeyType  KeyType
}

// Generate returns a new certificate and its key (PKCS#8). Without an issuer,
// it is self-signed. It expires with its issuer at the latest.
func Generate(request Request, issuer *Issuer, now time.Time) (certificate, privateKey string, err error) {
	template, err := request.template(now)
	if err != nil {
		return "", "", err
	}
	if issuer != nil {
		if request.Kind == CA && !issuer.SignsCAs() {
			return "", "", InputError("The CA that signs it may only sign certificates, no other CAs.")
		}
		// Programs take a certificate with the name of its issuer for self-signed.
		if strings.EqualFold(template.Subject.String(), issuer.cert.Subject.String()) {
			return "", "", InputError("The CA that signs it has the same name. Enter another common name.")
		}
		if template.NotAfter.After(issuer.cert.NotAfter) {
			template.NotAfter = issuer.cert.NotAfter
		}
		// Like VyOS does it: a CA below another one signs no further CAs.
		template.MaxPathLenZero = request.Kind == CA
	}

	key, err := request.KeyType.generate()
	if err != nil {
		return "", "", err
	}
	parent, signer := template, key
	if issuer != nil {
		parent, signer = issuer.cert, issuer.key
	}
	// Without a serial number, Go chooses a random one of 159 bits.
	der, err := x509.CreateCertificate(rand.Reader, template, parent, key.Public(), signer)
	if err != nil {
		return "", "", fmt.Errorf("creating the certificate: %w", err)
	}
	pkcs8, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return "", "", fmt.Errorf("encoding the key: %w", err)
	}
	return base64.StdEncoding.EncodeToString(der), base64.StdEncoding.EncodeToString(pkcs8), nil
}

func (r Request) template(now time.Time) (*x509.Certificate, error) {
	name := strings.TrimSpace(r.CommonName)
	if name == "" || len(name) > maxCommonName || strings.ContainsFunc(name, unicode.IsControl) {
		return nil, InputError(fmt.Sprintf("Enter a common name with at most %d characters.", maxCommonName))
	}
	if r.Days < 1 || r.Days > maxDays {
		return nil, InputError(fmt.Sprintf("Enter a number of days from 1 to %d.", maxDays))
	}
	notBefore := now.Add(-backdate)
	template := &x509.Certificate{
		Subject:   pkix.Name{CommonName: name},
		NotBefore: notBefore,
		// The last second counts too, and browsers have a limit.
		NotAfter:              notBefore.AddDate(0, 0, r.Days).Add(-time.Second),
		BasicConstraintsValid: true,
		KeyUsage:              x509.KeyUsageDigitalSignature,
	}
	switch r.Kind {
	case CA:
		if len(r.AltNames) > 0 {
			return nil, InputError("A CA has no alternative names.")
		}
		template.IsCA = true
		template.KeyUsage = x509.KeyUsageCertSign | x509.KeyUsageCRLSign
	case Server:
		template.ExtKeyUsage = []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}
	case Client:
		template.ExtKeyUsage = []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth}
	default:
		return nil, InputError("Unknown kind of certificate.")
	}
	if len(r.AltNames) > maxAltNames {
		return nil, InputError(fmt.Sprintf("Enter at most %d alternative names.", maxAltNames))
	}
	for _, name := range r.AltNames {
		if ip := net.ParseIP(name); ip != nil {
			template.IPAddresses = append(template.IPAddresses, ip)
		} else if isDNSName(name) {
			template.DNSNames = append(template.DNSNames, name)
		} else {
			return nil, InputError(fmt.Sprintf("%q is neither a DNS name nor an IP address.", name))
		}
	}
	return template, nil
}

var (
	dnsNamePattern = regexp.MustCompile(`^(\*\.)?[A-Za-z0-9_]([A-Za-z0-9_-]{0,61}[A-Za-z0-9_])?(\.[A-Za-z0-9_]([A-Za-z0-9_-]{0,61}[A-Za-z0-9_])?)*$`)
	// numericEnd is the end of a mistyped IPv4 address.
	numericEnd = regexp.MustCompile(`(^|\.)[0-9]+$`)
)

func isDNSName(name string) bool {
	return len(name) <= 253 && dnsNamePattern.MatchString(name) && !numericEnd.MatchString(name)
}

func (t KeyType) generate() (crypto.Signer, error) {
	switch t {
	case ECP256:
		return ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	case RSA2048:
		return rsa.GenerateKey(rand.Reader, 2048)
	case RSA4096:
		return rsa.GenerateKey(rand.Reader, 4096)
	}
	return nil, InputError("Unknown key type.")
}

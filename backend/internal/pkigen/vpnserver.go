package pkigen

import (
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"
)

// VPNServer is an OpenVPN server whose clients sign in with certificates.
type VPNServer struct {
	// RootCA is the name of the CA that the clients have to know.
	RootCA string

	cert         *x509.Certificate
	trusted      []string
	fingerprints []string
}

// ParseVPNServer reads the certificate of a server. cas has all CAs by their
// name, trusted the names of those that the server uses. With fingerprints, it
// only accepts the certificates with these. The error says why no client can
// connect with a file that only has the root CA.
func ParseVPNServer(certificate string, cas map[string]string, trusted, fingerprints []string, now time.Time) (*VPNServer, error) {
	server := &VPNServer{fingerprints: fingerprints}
	for _, name := range trusted {
		server.trusted = append(server.trusted, cas[name])
	}
	var err error
	if server.cert, err = parseCertificate(certificate); err != nil {
		return nil, InputError("The certificate of the server can't be read from the configuration.")
	}
	if now.After(server.cert.NotAfter) {
		return nil, InputError("The certificate of the server has expired.")
	}
	// OpenVPN asks for both because of "remote-cert-tls server".
	if server.cert.KeyUsage == 0 || !slices.Contains(server.cert.ExtKeyUsage, x509.ExtKeyUsageServerAuth) {
		return nil, InputError("The certificate of the server isn't marked as one for servers, so clients refuse it. Generate one for a server under PKI.")
	}

	path := chain(server.cert, slices.Collect(maps.Values(cas)))
	root := path[len(path)-1]
	if len(path) == 1 || !isSignedBy(root, root) {
		return nil, InputError("The root CA above the certificate of the server isn't under PKI, and clients need it.")
	}
	for _, name := range slices.Sorted(maps.Keys(cas)) {
		ca, err := parseCertificate(cas[name])
		if err != nil {
			continue
		}
		if ca.Equal(root) && server.RootCA == "" {
			server.RootCA = name
		}
		// The server sends those in between, if it has them.
		if slices.ContainsFunc(path[1:len(path)-1], ca.Equal) && !slices.Contains(server.trusted, cas[name]) {
			return nil, InputError(fmt.Sprintf("The certificate of the server is from the intermediate CA %s. Add that to the CA certificates of the server, so that clients get it.", name))
		}
	}
	return server, nil
}

// CheckClient returns the common name of the certificate of a client. The error
// says why it can't connect with it.
func (s *VPNServer) CheckClient(certificate, privateKey string, now time.Time) (commonName string, err error) {
	if _, err := PEM(certificate, privateKey, nil); err != nil {
		return "", err
	}
	der, _ := base64.StdEncoding.DecodeString(privateKey)
	switch keyKind(der) {
	case "PRIVATE KEY":
	case "ENCRYPTED PRIVATE KEY":
		return "", InputError("Its private key has a password.")
	default:
		// VyOS always writes the BEGIN line of the first kind.
		return "", InputError("Its private key isn't in the format PKCS#8.")
	}
	cert, err := parseCertificate(certificate)
	if err != nil {
		return "", InputError("Its certificate can't be read.")
	}
	usages := cert.ExtKeyUsage
	switch {
	case cert.Equal(s.cert):
		return "", InputError("It is that of the server.")
	case now.After(cert.NotAfter):
		return "", InputError("It has expired.")
	case len(usages)+len(cert.UnknownExtKeyUsage) > 0 && !slices.Contains(usages, x509.ExtKeyUsageClientAuth) && !slices.Contains(usages, x509.ExtKeyUsageAny):
		return "", InputError("It isn't for clients.")
	}
	if len(s.trusted) > 0 {
		path := chain(cert, s.trusted)
		if root := path[len(path)-1]; len(path) == 1 || !isSignedBy(root, root) {
			return "", InputError("The server doesn't accept the CA that has signed it.")
		}
	}
	if len(s.fingerprints) > 0 && !slices.ContainsFunc(s.fingerprints, func(accepted string) bool {
		sum := sha256.Sum256(cert.Raw)
		return strings.EqualFold(strings.ReplaceAll(accepted, ":", ""), hex.EncodeToString(sum[:]))
	}) {
		return "", InputError("The server only accepts certificates with certain fingerprints, and not this one.")
	}
	return cert.Subject.CommonName, nil
}

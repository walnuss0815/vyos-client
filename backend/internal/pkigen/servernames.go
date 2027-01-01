package pkigen

import (
	"crypto/x509"
	"net"
	"slices"
	"strings"
	"time"
)

// ServerNames are the names in the certificate of an IPsec server.
type ServerNames struct {
	// DNS can have names with a wildcard, such as *.example.com.
	DNS        []string
	IPs        []net.IP
	CommonName string
}

// ParseServerNames reads the names from a certificate. The error says why no
// client of Apple or Windows accepts it.
func ParseServerNames(certificate string, now time.Time) (*ServerNames, error) {
	cert, err := parseCertificate(certificate)
	if err != nil {
		return nil, InputError("The certificate of the router can't be read from the configuration.")
	}
	if now.After(cert.NotAfter) {
		return nil, InputError("The certificate of the router has expired.")
	}
	if !slices.Contains(cert.ExtKeyUsage, x509.ExtKeyUsageServerAuth) {
		return nil, InputError("The certificate of the router isn't marked as one for servers, so clients refuse it. Generate one for a server under PKI.")
	}
	return &ServerNames{DNS: cert.DNSNames, IPs: cert.IPAddresses, CommonName: cert.Subject.CommonName}, nil
}

// Identities returns what the router can call itself. Apple devices, like
// strongSwan, want exactly one of the alternative names, and ignore the common
// name. See https://docs.strongswan.org/docs/latest/interop/ios.html.
func (n *ServerNames) Identities() []string {
	names := slices.Clone(n.DNS)
	for _, ip := range n.IPs {
		names = append(names, ip.String())
	}
	return names
}

// HasIdentity reports whether name is one of the Identities.
func (n *ServerNames) HasIdentity(name string) bool {
	if ip := net.ParseIP(name); ip != nil && slices.ContainsFunc(n.IPs, ip.Equal) {
		return true
	}
	return slices.ContainsFunc(n.DNS, func(own string) bool { return strings.EqualFold(own, name) })
}

// Addresses returns where Windows can connect to. It compares the address with
// the DNS names and the common name, also if it is an IP address, and doesn't look
// at the IP addresses in the certificate. See
// https://docs.strongswan.org/docs/latest/interop/windowsCertRequirements.html.
func (n *ServerNames) Addresses() []string {
	names := slices.Clone(n.DNS)
	if n.CommonName != "" && !slices.Contains(names, n.CommonName) {
		names = append(names, n.CommonName)
	}
	return names
}

// HasAddress reports whether an address is one of the Addresses, or fits a wildcard.
func (n *ServerNames) HasAddress(address string) bool {
	_, parent, _ := strings.Cut(address, ".")
	return slices.ContainsFunc(n.Addresses(), func(own string) bool {
		return strings.EqualFold(own, address) ||
			(net.ParseIP(address) == nil && parent != "" && strings.EqualFold(own, "*."+parent))
	})
}

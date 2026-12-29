package servercert

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"crypto/tls"
	"encoding/pem"
	"errors"
	"fmt"
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// VyOS is what this package needs of *vyos.Client.
type VyOS interface {
	Exists(ctx context.Context, path []string) (bool, error)
	ShowConfig(ctx context.Context, path []string) (any, error)
	Show(ctx context.Context, path []string) (string, error)
}

var (
	// errMissing means that there certainly is no such entry.
	errMissing = errors.New("there is no such certificate in the VyOS PKI")
	// errUnusable wraps what waiting doesn't fix.
	errUnusable = errors.New("the certificate in the VyOS PKI can't be used")
)

func unusable(reason string) error {
	return fmt.Errorf("%w: %s", errUnusable, reason)
}

// apiError leaves out what VyOS answered, because that can contain the key.
func apiError(err error) error {
	var apiErr *vyos.APIError
	if !errors.As(err, &apiErr) {
		return err
	}
	if apiErr.StatusCode == http.StatusUnauthorized || apiErr.StatusCode == http.StatusForbidden {
		return unusable("the VyOS API rejects VYOS_API_KEY")
	}
	return fmt.Errorf("the VyOS API answered with status %d", apiErr.StatusCode)
}

// readPKI returns the certificate `pki certificate <name>` with its key.
// Errors other than errMissing and errUnusable may go away by themselves.
func readPKI(ctx context.Context, api VyOS, name string) (*tls.Certificate, error) {
	// While VyOS starts, its API answers before the configuration is loaded,
	// and everything looks missing. The API itself needs this node.
	loaded, err := api.Exists(ctx, []string{"service", "https"})
	if err != nil {
		return nil, apiError(err)
	}
	if !loaded {
		return nil, errors.New("VyOS hasn't loaded its configuration yet")
	}

	path := []string{"pki", "certificate", name}
	node, err := api.ShowConfig(ctx, path)
	if vyos.IsEmptyPath(err) {
		return nil, errMissing
	}
	if err != nil {
		return nil, apiError(err)
	}
	entry, _ := node.(map[string]any)

	// The only way to the key of an ACME certificate, which isn't part of the
	// configuration, and to the intermediate certificates of any other.
	out, err := api.Show(ctx, append(path, "private", "pem", "full-chain"))
	var apiErr *vyos.APIError
	if err != nil && !errors.As(err, &apiErr) {
		return nil, err
	}
	// VyOS also reports a success if it has nothing to show.
	if cert, err := parse([]byte(out)); err == nil {
		return cert, nil
	}

	if _, isACME := entry["acme"]; isACME {
		return nil, unusable("VyOS returned no key for this ACME certificate. " +
			"Either it isn't issued yet, or this release of VyOS can't return it (rolling since June 2026 can)")
	}
	// Older releases can't show the key.
	private, _ := entry["private"].(map[string]any)
	if _, isEncrypted := private["password-protected"]; isEncrypted {
		return nil, unusable("its key is protected with a password")
	}
	certificate, _ := entry["certificate"].(string)
	key, _ := private["key"].(string)
	if certificate == "" || key == "" {
		return nil, unusable("it has no certificate or no key")
	}
	cert, err := parse([]byte(armor("CERTIFICATE", certificate) + armor("PRIVATE KEY", key)))
	if err != nil {
		return nil, unusable(err.Error())
	}
	return cert, nil
}

// armor turns a value of the VyOS configuration into PEM.
func armor(kind, base64 string) string {
	return "-----BEGIN " + kind + "-----\n" + base64 + "\n-----END " + kind + "-----\n"
}

// parse reads a certificate, its intermediates and its key. Its errors never
// contain any of them.
func parse(data []byte) (*tls.Certificate, error) {
	cert, err := tls.X509KeyPair(data, data)
	if err != nil {
		return nil, errors.New("certificate and key are unreadable or don't belong together")
	}
	// Go loads other keys too, but then browsers can't connect.
	switch key := cert.Leaf.PublicKey.(type) {
	case *rsa.PublicKey:
		if key.N.BitLen() >= 2048 {
			return &cert, nil
		}
	case *ecdsa.PublicKey:
		if key.Curve != elliptic.P224() {
			return &cert, nil
		}
	}
	return nil, errors.New("browsers need an RSA key of at least 2048 bits, or an EC key of at least 256 bits")
}

// chainOf returns the certificates in PEM data.
func chainOf(data []byte) [][]byte {
	var chain [][]byte
	for {
		var block *pem.Block
		if block, data = pem.Decode(data); block == nil {
			return chain
		}
		if block.Type == "CERTIFICATE" {
			chain = append(chain, block.Bytes)
		}
	}
}

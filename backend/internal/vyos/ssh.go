package vyos

import (
	"context"
	"errors"
	"net/netip"
	"strings"
)

// SSHHostKey is a public key that the router proves its identity with.
type SSHHostKey struct {
	Type string `json:"type"`
	// Bits is the size of the key.
	Bits        string `json:"bits"`
	Fingerprint string `json:"fingerprint"`
}

var (
	errUnknownSSHHostKeys = errors.New("vyos: unexpected answer for the SSH host keys")
	errUnknownSSHBlocked  = errors.New("vyos: unexpected answer for the addresses blocked by SSH")
)

// ShowSSHHostKeys returns the fingerprints of the router's host keys.
func (c *Client) ShowSSHHostKeys(ctx context.Context) ([]SSHHostKey, error) {
	out, err := c.Show(ctx, []string{"ssh", "fingerprints"})
	if err != nil {
		return nil, withoutOutput(err, "the SSH host keys")
	}
	keys := []SSHHostKey{}
	switch strings.TrimSpace(out) {
	case "SSH server is not enabled.":
		return nil, ErrNotConfigured
	case "No SSH server public keys are found.":
		return keys, nil
	}
	rows, ok := parseKnownTable(out, "Type", "Key Size", "Fingerprint")
	if !ok {
		return nil, errUnknownSSHHostKeys
	}
	for _, row := range rows {
		keys = append(keys, SSHHostKey{Type: row["Type"], Bits: row["Key Size"], Fingerprint: row["Fingerprint"]})
	}
	return keys, nil
}

// ShowSSHBlocked returns the addresses that failed to log in too often. This
// is personal data: don't log it.
func (c *Client) ShowSSHBlocked(ctx context.Context) ([]string, error) {
	out, err := c.Show(ctx, []string{"ssh", "dynamic-protection"})
	if err != nil {
		return nil, withoutOutput(err, "the addresses blocked by SSH")
	}
	addresses := []string{}
	switch text := strings.TrimSpace(out); text {
	case "SSH server dynamic-protection is not enabled.":
		return nil, ErrNotConfigured
	case "No blocked attackers.":
		return addresses, nil
	default:
		list, ok := strings.CutPrefix(text, "Blocked attackers:")
		if !ok {
			return nil, errUnknownSSHBlocked
		}
		addresses = append(addresses, strings.Fields(list)...)
	}
	for _, address := range addresses {
		_, addressErr := netip.ParseAddr(address)
		_, prefixErr := netip.ParsePrefix(address)
		if addressErr != nil && prefixErr != nil {
			return nil, errUnknownSSHBlocked
		}
	}
	return addresses, nil
}

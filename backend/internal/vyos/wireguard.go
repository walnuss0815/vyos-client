package vyos

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"
)

// WireGuardStatus is the live state of a WireGuard interface.
type WireGuardStatus struct {
	Name string `json:"name"`
	// PublicKey belongs to the private key, which VyOS never shows here.
	PublicKey string          `json:"publicKey"`
	Peers     []WireGuardPeer `json:"peers"`
}

// WireGuardPeer is the live state of a peer. Disabled ones have none. The
// sizes are as VyOS rounds them, such as "1.21 MiB".
type WireGuardPeer struct {
	PublicKey string `json:"publicKey"`
	// LastHandshakeSeconds is how long ago the last contact was, by the clock
	// of the router. Nil if there never was one.
	LastHandshakeSeconds *int64 `json:"lastHandshakeSeconds,omitempty"`
	Received             string `json:"received,omitempty"`
	Sent                 string `json:"sent,omitempty"`
}

var (
	errUnknownWireGuard = errors.New("vyos: unexpected answer for the WireGuard state")

	wireGuardNamePattern = regexp.MustCompile(`^wg\d+$`)
	wireGuardKeyPattern  = regexp.MustCompile(`^[A-Za-z0-9+/]{43}=$`)
	wgTimePattern        = regexp.MustCompile(`^(\d+) (year|day|hour|minute|second)s?$`)
	timedeltaPattern     = regexp.MustCompile(`^(?:(-?\d+) days?, )?(\d+):(\d\d):(\d\d)$`)
	wireGuardTransfer    = regexp.MustCompile(`^(.+) received, (.+) sent$`)

	wgTimeUnits = map[string]int64{"year": 365 * 86400, "day": 86400, "hour": 3600, "minute": 60, "second": 1}
)

// IsWireGuardName reports whether name can be a WireGuard interface.
func IsWireGuardName(name string) bool {
	return wireGuardNamePattern.MatchString(name)
}

// ShowWireGuard returns the state of one interface, or nil if the router
// doesn't have it. The command is the only one with the handshakes that hides
// the private and preshared keys itself.
func (c *Client) ShowWireGuard(ctx context.Context, name string) (*WireGuardStatus, error) {
	out, err := c.showService(ctx, []string{"interfaces", "wireguard", name, "summary"})
	if errors.Is(err, ErrNotConfigured) {
		return nil, nil
	}
	if err != nil {
		return nil, withoutOutput(err, "the WireGuard state")
	}
	if strings.Contains(out, "No such device") {
		return nil, nil
	}
	return parseWireGuard(out)
}

// parseWireGuard reads the output of `wg show` on older versions, which starts
// a peer with its public key, and that of VyOS itself on newer ones, which
// starts it with its name.
func parseWireGuard(out string) (*WireGuardStatus, error) {
	status := &WireGuardStatus{Peers: []WireGuardPeer{}}
	inPeer := false
	for line := range strings.Lines(out) {
		label, value, _ := strings.Cut(strings.TrimSpace(line), ": ")
		if label == "peer" {
			inPeer = true
			status.Peers = append(status.Peers, WireGuardPeer{PublicKey: value})
			continue
		}
		if !inPeer {
			switch label {
			case "interface":
				status.Name = value
			case "public key":
				status.PublicKey = value
			}
			continue
		}
		peer := &status.Peers[len(status.Peers)-1]
		switch label {
		case "public key":
			peer.PublicKey = value
		case "latest handshake":
			seconds, ok := parseHandshakeAge(value)
			if !ok {
				return nil, errUnknownWireGuard
			}
			peer.LastHandshakeSeconds = &seconds
		case "transfer":
			if m := wireGuardTransfer.FindStringSubmatch(value); m != nil {
				peer.Received, peer.Sent = m[1], m[2]
			}
		}
	}
	if status.Name == "" || (status.PublicKey != "" && !wireGuardKeyPattern.MatchString(status.PublicKey)) {
		return nil, errUnknownWireGuard
	}
	for _, peer := range status.Peers {
		if !wireGuardKeyPattern.MatchString(peer.PublicKey) {
			return nil, errUnknownWireGuard
		}
	}
	return status, nil
}

// parseHandshakeAge reads "1 minute, 5 seconds ago" and "1 day, 0:01:05".
func parseHandshakeAge(text string) (int64, bool) {
	if m := timedeltaPattern.FindStringSubmatch(text); m != nil {
		var seconds int64
		for i, size := range []int64{86400, 3600, 60, 1} {
			n, _ := strconv.ParseInt(m[i+1], 10, 64)
			seconds += n * size
		}
		return max(0, seconds), true
	}
	// The clock of the router was set back.
	if text == "Now" || strings.HasPrefix(text, "(") {
		return 0, true
	}
	text, ok := strings.CutSuffix(text, " ago")
	var seconds int64
	for part := range strings.SplitSeq(text, ", ") {
		m := wgTimePattern.FindStringSubmatch(part)
		if m == nil {
			return 0, false
		}
		n, _ := strconv.ParseInt(m[1], 10, 64)
		seconds += n * wgTimeUnits[m[2]]
	}
	return seconds, ok
}

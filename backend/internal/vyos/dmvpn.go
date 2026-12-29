package vyos

import (
	"context"
	"errors"
	"strings"
)

// DMVPNPeer is another router that a DMVPN tunnel of this router knows.
type DMVPNPeer struct {
	Interface string `json:"interface"`
	// Kind is the word of FRR: "nhs" for a hub that this router is registered
	// at, "dynamic" for a spoke that is registered here, "cached" for a spoke
	// with a direct connection, "static", "incomplete" or "negative".
	Kind string `json:"kind"`
	// Address is the one in the tunnel.
	Address string `json:"address"`
	// PublicAddress is empty if it isn't known (yet).
	PublicAddress string `json:"publicAddress,omitempty"`
}

var errUnknownDMVPN = errors.New("vyos: unexpected answer for the DMVPN peers")

// ShowDMVPNPeers returns the other routers of all DMVPN tunnels.
func (c *Client) ShowDMVPNPeers(ctx context.Context) ([]DMVPNPeer, error) {
	out, err := c.Show(ctx, []string{"ip", "nhrp", "cache"})
	if err != nil {
		return nil, withoutOutput(err, "the DMVPN peers")
	}
	return parseDMVPNPeers(out)
}

func parseDMVPNPeers(out string) ([]DMVPNPeer, error) {
	peers := []DMVPNPeer{}
	header, rows, _ := strings.Cut(strings.TrimSpace(out), "\n")
	if header == "% No entries" {
		return peers, nil
	}
	if columns := strings.Fields(header); len(columns) < 4 || strings.Join(columns[:4], " ") != "Iface Type Protocol NBMA" {
		return nil, errUnknownDMVPN
	}
	for line := range strings.Lines(rows) {
		// The columns after these can be empty.
		row := strings.Fields(line)
		if len(row) == 0 {
			continue
		}
		if len(row) < 3 {
			return nil, errUnknownDMVPN
		}
		// This router itself.
		if row[1] == "local" {
			continue
		}
		peer := DMVPNPeer{Interface: row[0], Kind: row[1], Address: row[2]}
		if len(row) > 3 && strings.Contains(row[3], ".") {
			peer.PublicAddress = row[3]
		}
		peers = append(peers, peer)
	}
	return peers, nil
}

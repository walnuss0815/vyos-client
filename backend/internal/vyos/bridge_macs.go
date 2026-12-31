package vyos

import (
	"context"
	"errors"
	"regexp"
)

// BridgeMAC is a device that a bridge has seen behind one of its ports. This
// is personal data: don't log it.
type BridgeMAC struct {
	MACAddress string `json:"macAddress"`
	// Vendor is set by the API from the list of vendors, see Vendors.Lookup.
	Vendor string `json:"vendor,omitempty"`
	// Port is the member of the bridge.
	Port   string `json:"port"`
	Bridge string `json:"bridge"`
}

var (
	errUnknownBridgeMACs = errors.New("vyos: unexpected answer for the MAC addresses of a bridge")

	// Mirrors isBridgeInterface in frontend/src/lib/interfaceType.ts.
	bridgeNamePattern = regexp.MustCompile(`^br\d+$`)
)

// IsBridgeName reports whether name is a bridge from the configuration, not
// one that VyOS has made for a network of containers.
func IsBridgeName(name string) bool {
	return bridgeNamePattern.MatchString(name)
}

// ShowBridgeMACs returns the devices behind the ports of one bridge, without
// the addresses of the router itself.
func (c *Client) ShowBridgeMACs(ctx context.Context, bridge string) ([]BridgeMAC, error) {
	out, err := c.Show(ctx, []string{"bridge", bridge, "fdb"})
	if err != nil {
		return nil, withoutOutput(err, "the MAC addresses of a bridge")
	}
	rows, ok := parseKnownTable(out, "Interface", "Mac address", "State")
	if !ok {
		return nil, errUnknownBridgeMACs
	}
	macs := []BridgeMAC{}
	// VyOS has a line for each VLAN, without its number.
	seen := map[BridgeMAC]bool{}
	for _, row := range rows {
		mac := BridgeMAC{MACAddress: row["Mac address"], Port: row["Interface"], Bridge: bridge}
		if row["State"] == "permanent" || mac.Port == bridge || seen[mac] {
			continue
		}
		seen[mac] = true
		macs = append(macs, mac)
	}
	return macs, nil
}

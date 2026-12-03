package vyos

import (
	"context"
	"regexp"
	"strconv"
	"strings"
)

// InterfaceLink is an Ethernet port's negotiated link speed and duplex.
// Zero values mean VyOS reported them as unknown (link down, or a
// virtual NIC that has no speed), and are omitted from JSON.
type InterfaceLink struct {
	SpeedMbps int    `json:"speedMbps,omitempty"`
	Duplex    string `json:"duplex,omitempty"`
}

// Mirrors frontend/src/lib/interfaceType.ts's isEthernetInterface.
var ethernetInterfaceNamePattern = regexp.MustCompile(`^(lan|eth|eno|ens|enp|enx)\d[0-9a-zA-Z]*$`)

// IsEthernetInterfaceName reports whether name is an Ethernet port
// itself - not a VLAN on one (eth0.10) or any virtual interface.
func IsEthernetInterfaceName(name string) bool {
	return ethernetInterfaceNamePattern.MatchString(name)
}

// ParseEthtoolLink reads the "Speed:" and "Duplex:" lines of plain
// `ethtool <port>` output, which is all `show interfaces ethernet
// <port> physical` offers - there is no JSON form.
func ParseEthtoolLink(text string) InterfaceLink {
	var link InterfaceLink
	for _, line := range strings.Split(text, "\n") {
		key, value, ok := strings.Cut(strings.TrimSpace(line), ":")
		if !ok {
			continue
		}
		value = strings.TrimSpace(value)
		switch key {
		case "Speed":
			if mbps, err := strconv.Atoi(strings.TrimSuffix(value, "Mb/s")); err == nil {
				link.SpeedMbps = mbps
			}
		case "Duplex":
			if d := strings.ToLower(value); d == "full" || d == "half" {
				link.Duplex = d
			}
		}
	}
	return link
}

// ShowEthernetLink returns the link speed and duplex of one Ethernet
// port. Each call is one op-mode round trip, so callers should not poll
// it at the live-chart cadence.
func (c *Client) ShowEthernetLink(ctx context.Context, name string) (InterfaceLink, error) {
	text, err := c.Show(ctx, []string{"interfaces", "ethernet", name, "physical"})
	if err != nil {
		return InterfaceLink{}, err
	}
	return ParseEthtoolLink(text), nil
}

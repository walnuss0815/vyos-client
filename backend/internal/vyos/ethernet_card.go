package vyos

import (
	"context"
	"errors"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// EthernetCard is what the network card behind a port can do, as far as it
// decides which settings VyOS accepts.
type EthernetCard struct {
	InterfaceLink
	Driver          string `json:"driver"`
	AutoNegotiation bool   `json:"autoNegotiation"`
	// Modes are the speeds that can be fixed, such as "1000/full".
	Modes []string `json:"modes"`
	// The largest ring buffers, or 0 if the card has none to change.
	RingRxMax int `json:"ringRxMax"`
	RingTxMax int `json:"ringTxMax"`
	// Offloads are those that can be switched, by their names in the
	// configuration. It is null if that isn't known.
	Offloads []string `json:"offloads"`
}

var (
	linkModePattern   = regexp.MustCompile(`\b(\d+)base[^\s/]*/(Half|Full)`)
	linkModesPattern  = regexp.MustCompile(`Supported link modes:([^:]*)\n`)
	ringMaxPattern    = regexp.MustCompile(`(?s)Pre-set maximums:(.*?)Current hardware settings:`)
	ringSizePattern   = regexp.MustCompile(`(?m)^(RX|TX):\s+(\d+)`)
	cardDriverPattern = regexp.MustCompile(`(?m)^driver: (\S+)`)

	// VyOS refuses to fix the speed with these drivers, whatever the card says.
	driversWithoutSpeed = []string{
		"vmxnet3", "virtio_net", "xen_netfront", "iavf", "ice", "i40e", "hv_netvsc", "veth", "ixgbevf", "tun", "vif",
	}

	// How `ethtool` calls the options of `offload`.
	offloadFeatures = []struct{ feature, option string }{
		{"generic-receive-offload", "gro"},
		{"generic-segmentation-offload", "gso"},
		{"tcp-segmentation-offload", "tso"},
		{"scatter-gather", "sg"},
		{"rx-checksumming", "rx"},
		{"large-receive-offload", "lro"},
		{"hw-tc-offload", "hw-tc-offload"},
	}
)

// ShowEthernetCard asks about one port, whose name must be an
// IsEthernetInterfaceName. It takes two requests to the router.
func (c *Client) ShowEthernetCard(ctx context.Context, name string) (EthernetCard, error) {
	text, err := c.Show(ctx, []string{"interfaces", "ethernet", name, "physical"})
	if err != nil {
		return EthernetCard{}, err
	}
	card := parseEthernetCard(text)
	features, err := c.Show(ctx, []string{"interfaces", "ethernet", name, "physical", "offload"})
	if errors.Is(err, ErrCommitRunning) {
		return EthernetCard{}, err
	}
	// The rest is useful without it.
	if err == nil {
		card.Offloads = parseOffloads(features)
	}
	return card, nil
}

func parseEthernetCard(text string) EthernetCard {
	card := EthernetCard{
		InterfaceLink:   ParseEthtoolLink(text),
		AutoNegotiation: strings.Contains(text, "\tAuto-negotiation: on"),
		Modes:           []string{},
	}
	if driver := cardDriverPattern.FindStringSubmatch(text); driver != nil {
		card.Driver = driver[1]
	}
	if modes := linkModesPattern.FindStringSubmatch(text); modes != nil && !slices.Contains(driversWithoutSpeed, card.Driver) {
		for _, mode := range linkModePattern.FindAllStringSubmatch(modes[1], -1) {
			if value := mode[1] + "/" + strings.ToLower(mode[2]); !slices.Contains(card.Modes, value) {
				card.Modes = append(card.Modes, value)
			}
		}
	}
	if maximums := ringMaxPattern.FindStringSubmatch(text); maximums != nil {
		for _, ring := range ringSizePattern.FindAllStringSubmatch(maximums[1], -1) {
			size, _ := strconv.Atoi(ring[2])
			if ring[1] == "RX" {
				card.RingRxMax = size
			} else {
				card.RingTxMax = size
			}
		}
	}
	return card
}

// parseOffloads reads a table that has only what can be switched.
func parseOffloads(text string) []string {
	options := []string{}
	for _, line := range strings.Split(text, "\n") {
		fields := strings.Fields(line)
		for _, known := range offloadFeatures {
			if len(fields) > 1 && fields[0] == known.feature {
				options = append(options, known.option)
			}
		}
	}
	return options
}

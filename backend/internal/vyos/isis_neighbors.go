package vyos

import (
	"context"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// ISISNeighbor is the live state of one neighbor of IS-IS or OpenFabric. A
// router has several if it is on several interfaces, and with IS-IS one for
// each level.
type ISISNeighbor struct {
	// Name is the host name of the neighbor, or its system ID until it is
	// known.
	Name string `json:"name"`
	// Interface is empty if it can't be told apart from the name: then the name
	// contains both.
	Interface string `json:"interface"`
	// Domain is only for OpenFabric.
	Domain string `json:"domain,omitempty"`
	// Level is 1, 2 or 3 for both. OpenFabric always has 2.
	Level int `json:"level"`
	// State is FRR's own word, such as "Up" or "Initializing".
	State string `json:"state"`
}

// ShowISISNeighbors returns the neighbors in a VRF, or with "" those of the
// router itself, and ErrNotConfigured if IS-IS doesn't run there.
func (c *Client) ShowISISNeighbors(ctx context.Context, vrf string) ([]ISISNeighbor, error) {
	command, err := ospfNeighborCommand(vrf, "isis")
	if err != nil {
		return nil, err
	}
	neighbors, err := c.showISISNeighbors(ctx, command)
	for i := range neighbors {
		neighbors[i].Domain = "" // VyOS always calls it "VyOS".
	}
	return neighbors, err
}

// ShowOpenFabricNeighbors returns the neighbors in all domains, or
// ErrNotConfigured if there is none.
func (c *Client) ShowOpenFabricNeighbors(ctx context.Context) ([]ISISNeighbor, error) {
	return c.showISISNeighbors(ctx, []string{"openfabric", "neighbor"})
}

// FRR pads the name to 20 characters and the interface to 12, without a space
// after longer ones, so the columns behind them are read from the right.
var isisNeighborPattern = regexp.MustCompile(`^(.*)([123])\s+(\S+)\s+\S+\s+\S+$`)

const isisInterfaceWidth = 12

// splitISISNeighbor returns the name and the interface at the start of a row.
func splitISISNeighbor(text string) (name, iface string) {
	fields := strings.Fields(text)
	if len(fields) == 2 {
		return fields[0], fields[1]
	}
	// A long name and a short interface, which fills its column with spaces.
	if len(text) > isisInterfaceWidth && strings.HasSuffix(text, " ") {
		split := len(text) - isisInterfaceWidth
		return text[:split], strings.TrimSpace(text[split:])
	}
	return strings.TrimSpace(text), ""
}

// showISISNeighbors reads the text: the JSON of FRR leaves out all neighbors
// of an area but the last one.
func (c *Client) showISISNeighbors(ctx context.Context, command []string) ([]ISISNeighbor, error) {
	text, err := c.Show(ctx, command)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(text) == "" {
		return nil, ErrNotConfigured
	}

	// Area VyOS:
	//  System Id           Interface   L  State         Holdtime SNPA
	//  core1               eth1        1  Up            28       6a47.be6b.52bc
	neighbors := []ISISNeighbor{}
	domain, hasHeader := "", false
	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)
		if name, isArea := strings.CutPrefix(line, "Area "); isArea && strings.HasSuffix(name, ":") {
			domain, hasHeader = strings.TrimSuffix(name, ":"), false
			continue
		}
		switch {
		case line == "":
		case strings.Join(strings.Fields(line), " ") == "System Id Interface L State Holdtime SNPA":
			hasHeader = true
		default:
			match := isisNeighborPattern.FindStringSubmatch(line)
			if !hasHeader || match == nil || strings.TrimSpace(match[1]) == "" {
				return nil, fmt.Errorf("vyos: unexpected IS-IS neighbor: %q", line)
			}
			name, iface := splitISISNeighbor(match[1])
			level, _ := strconv.Atoi(match[2])
			neighbors = append(neighbors,
				ISISNeighbor{Name: name, Interface: iface, Domain: domain, Level: level, State: match[3]})
		}
	}
	return neighbors, nil
}

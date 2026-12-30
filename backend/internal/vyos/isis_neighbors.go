package vyos

import (
	"context"
	"fmt"
	"strconv"
	"strings"
)

// ISISNeighbor is the live state of one neighbor of IS-IS or OpenFabric. A
// router has several if it is on several interfaces, and with IS-IS one for
// each level.
type ISISNeighbor struct {
	// Name is the host name of the neighbor, or its system ID until it is
	// known.
	Name      string `json:"name"`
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
		fields := strings.Fields(line)
		switch {
		case len(fields) == 0:
		case strings.Join(fields, " ") == "System Id Interface L State Holdtime SNPA":
			hasHeader = true
		case hasHeader && len(fields) == 6:
			level, err := strconv.Atoi(fields[2])
			if err != nil {
				return nil, fmt.Errorf("vyos: unexpected IS-IS neighbor: %q", line)
			}
			neighbors = append(neighbors,
				ISISNeighbor{Name: fields[0], Interface: fields[1], Domain: domain, Level: level, State: fields[3]})
		default:
			return nil, fmt.Errorf("vyos: unexpected IS-IS neighbor: %q", line)
		}
	}
	return neighbors, nil
}

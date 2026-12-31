package vyos

import (
	"context"
	"errors"
)

// Neighbor is a device that the router has looked up in one of its networks.
// This is personal data: don't log it.
type Neighbor struct {
	Address   string `json:"address"`
	Interface string `json:"interface"`
	// MACAddress is empty if the device doesn't answer.
	MACAddress string `json:"macAddress"`
	// Vendor is set by the API from the list of vendors, see Vendors.Lookup.
	Vendor string `json:"vendor,omitempty"`
	// State is as the kernel calls it, such as "STALE". There can be several,
	// separated by commas.
	State string `json:"state"`
}

var (
	errUnknownNeighbors = errors.New("vyos: unexpected answer for the neighbors")

	neighborPaths = map[string][]string{
		"ipv4": {"arp"},
		"ipv6": {"ipv6", "neighbors"},
	}
)

// IsNeighborFamily reports whether ShowNeighbors knows the address family.
func IsNeighborFamily(family string) bool {
	return neighborPaths[family] != nil
}

// ShowNeighbors returns the ARP table for ipv4, and the NDP table for ipv6.
func (c *Client) ShowNeighbors(ctx context.Context, family string) ([]Neighbor, error) {
	out, err := c.Show(ctx, neighborPaths[family])
	if err != nil {
		return nil, withoutOutput(err, "the neighbors")
	}
	rows, ok := parseKnownTable(out, "Address", "Interface", "Link layer address", "State")
	if !ok {
		return nil, errUnknownNeighbors
	}
	neighbors := make([]Neighbor, 0, len(rows))
	for _, row := range rows {
		neighbors = append(neighbors, Neighbor{
			Address:    row["Address"],
			Interface:  row["Interface"],
			MACAddress: row["Link layer address"],
			State:      row["State"],
		})
	}
	return neighbors, nil
}

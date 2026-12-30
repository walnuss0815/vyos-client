package vyos

import (
	"context"
	"fmt"
	"net/netip"
	"regexp"
	"strings"
)

// PIMStatus is what PIM, for one IP version, does now.
type PIMStatus struct {
	// Running is false if the service for IPv4 has stopped. VyOS doesn't start
	// it again before the next change to PIM.
	Running          bool              `json:"running"`
	Neighbors        []PIMNeighbor     `json:"neighbors"`
	RendezvousPoints []RendezvousPoint `json:"rendezvousPoints"`
	Groups           []MulticastGroup  `json:"groups"`
}

// PIMNeighbor is another router that speaks PIM.
type PIMNeighbor struct {
	Address   string `json:"address"`
	Interface string `json:"interface"`
	// Uptime is how long it is there, as the router writes it: "00:04:37".
	Uptime string `json:"uptime"`
}

// RendezvousPoint is one that the router uses, from its configuration or
// announced by another router.
type RendezvousPoint struct {
	Address string `json:"address"`
	// Groups is a range of groups or the name of a prefix list.
	Groups string `json:"groups"`
	// Interface that leads to it, or empty without a route to it.
	Interface string `json:"interface"`
	// Self is true if this router is the rendezvous point.
	Self bool `json:"self"`
	// Learned is true if another router has announced it.
	Learned bool `json:"learned"`
}

var (
	pimNeighborPattern = regexp.MustCompile(`^(\S+)\s+([\da-f.:]+)\s+(\S+)\s+\S+\s+\d+$`)
	pimRPPattern       = regexp.MustCompile(`^([\da-f.:]+)\s+(\S+)\s+(\S+)\s+(yes|no)\s+(\S+)\s+\S+$`)
	igmpGroupPattern   = regexp.MustCompile(`^(\S+)\s+([\d.]+)\s+(\S+)\s+\S+\s+(\d+)\s+\d+\s+\S+$`)
	mldGroupPattern    = regexp.MustCompile(`^(\S+)\s+([\da-f.:]+)\s+\d+\s+\S+$`)
)

// Groups that routers join themselves, to find each other.
var routerGroups = map[netip.Addr]bool{
	netip.MustParseAddr("224.0.1.39"): true,
	netip.MustParseAddr("224.0.1.40"): true,
	netip.MustParseAddr("ff05::2"):    true,
}

// isRoutedGroup reports whether devices can ask for the group in another
// network. Routers never forward the others: they are for the network itself.
func isRoutedGroup(address string) bool {
	group, err := netip.ParseAddr(address)
	return err == nil && !group.IsLinkLocalMulticast() && !group.IsInterfaceLocalMulticast() && !routerGroups[group]
}

// ShowPIM returns the state of PIM for IPv4 or IPv6.
func (c *Client) ShowPIM(ctx context.Context, ipv6 bool) (*PIMStatus, error) {
	family, membership := "ip", "igmp"
	if ipv6 {
		family, membership = "ipv6", "mld"
	}
	status := &PIMStatus{Neighbors: []PIMNeighbor{}, RendezvousPoints: []RendezvousPoint{}, Groups: []MulticastGroup{}}

	lines, err := c.showPIMTable(ctx, "Interface", family, "pim", "neighbor")
	if err != nil {
		return nil, err
	}
	if lines == nil {
		return status, nil
	}
	for _, line := range lines {
		match := pimNeighborPattern.FindStringSubmatch(line)
		if match == nil {
			return nil, fmt.Errorf("vyos: unexpected PIM neighbor: %q", line)
		}
		status.Neighbors = append(status.Neighbors, PIMNeighbor{Interface: match[1], Address: match[2], Uptime: match[3]})
	}

	if lines, err = c.showPIMTable(ctx, "RP address", family, "pim", "rp-info"); err != nil {
		return nil, err
	}
	for _, line := range lines {
		match := pimRPPattern.FindStringSubmatch(line)
		if match == nil {
			return nil, fmt.Errorf("vyos: unexpected rendezvous point: %q", line)
		}
		rp := RendezvousPoint{Address: match[1], Groups: match[2], Self: match[4] == "yes", Learned: match[5] != "Static"}
		if match[3] != "Unknown" {
			rp.Interface = match[3]
		}
		status.RendezvousPoints = append(status.RendezvousPoints, rp)
	}

	if lines, err = c.showPIMTable(ctx, "Interface", family, membership, "groups"); err != nil {
		return nil, err
	}
	pattern := igmpGroupPattern
	if ipv6 {
		pattern = mldGroupPattern
	}
	for _, line := range lines {
		match := pattern.FindStringSubmatch(line)
		if match == nil {
			return nil, fmt.Errorf("vyos: unexpected multicast group: %q", line)
		}
		// Only from certain senders, but from none anymore.
		isLeft := !ipv6 && match[3] == "INCL" && match[4] == "0"
		if isRoutedGroup(match[2]) && !isLeft {
			status.Groups = append(status.Groups, MulticastGroup{Interface: match[1], Address: match[2]})
		}
	}
	status.Running = lines != nil
	return status, nil
}

// showPIMTable returns the rows below the header that starts with a certain
// column, or nil if the service doesn't run.
func (c *Client) showPIMTable(ctx context.Context, column string, path ...string) ([]string, error) {
	text, err := c.Show(ctx, path)
	if err != nil {
		return nil, err
	}
	if strings.HasSuffix(strings.TrimSpace(text), "is not running") {
		return nil, nil
	}
	rows := []string{}
	hasHeader := false
	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(line, column):
			hasHeader = true
		case hasHeader && line != "":
			rows = append(rows, line)
		}
	}
	if !hasHeader {
		return nil, fmt.Errorf("vyos: unexpected answer to show %s", strings.Join(path, " "))
	}
	return rows, nil
}

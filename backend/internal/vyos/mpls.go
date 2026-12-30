package vyos

import (
	"context"
	"fmt"
	"regexp"
	"strings"
)

// LDPNeighbor is another router that this one exchanges MPLS labels with, or
// hears without having a session.
type LDPNeighbor struct {
	RouterID string `json:"routerId"`
	// Family is "ipv4" or "ipv6".
	Family string `json:"family"`
	// State is "connected", "connecting", or "heard" without any session.
	State string `json:"state"`
	// Uptime of the session, as the router writes it: "00:00:44".
	Uptime string `json:"uptime,omitempty"`
	// Sources are the interfaces on which the neighbor is heard, or its address
	// if it is not a direct one.
	Sources []string `json:"sources"`
}

// SRv6Locator is a range of addresses that the routing service uses for the
// segments of this router.
type SRv6Locator struct {
	Name   string `json:"name"`
	Prefix string `json:"prefix"`
	Up     bool   `json:"up"`
}

var (
	// A state can consist of two words: "NON EXISTENT".
	ldpNeighborPattern  = regexp.MustCompile(`^(ipv[46])\s+(\S+)\s+([A-Z][A-Z ]*[A-Z])\s+\S+\s+(\S+)$`)
	ldpDiscoveryPattern = regexp.MustCompile(`^(ipv[46])\s+(\S+)\s+(?:Link|Targeted)\s+(\S+)\s+\d+$`)
	mplsLabelPattern    = regexp.MustCompile(`(?m)^\s*(\d+)\s+LDP\s`)
	srv6LocatorPattern  = regexp.MustCompile(`^(\S+)\s+\d+\s+(\S+/\d+)\s+(Up|Down)$`)
)

// ShowLDPNeighbors returns no neighbors if LDP doesn't run.
func (c *Client) ShowLDPNeighbors(ctx context.Context) ([]LDPNeighbor, error) {
	sessions, err := c.showLDPTable(ctx, "neighbor", ldpNeighborPattern)
	if err != nil {
		return nil, err
	}
	discovered, err := c.showLDPTable(ctx, "discovery", ldpDiscoveryPattern)
	if err != nil {
		return nil, err
	}

	neighbors := []LDPNeighbor{}
	for _, match := range sessions {
		neighbor := LDPNeighbor{Family: match[1], RouterID: match[2], State: "connecting", Sources: []string{}}
		if match[3] == "OPERATIONAL" {
			neighbor.State, neighbor.Uptime = "connected", match[4]
		}
		neighbors = append(neighbors, neighbor)
	}
	for _, match := range discovered {
		family, id, source := match[1], match[2], match[3]
		// A session can carry the labels of both families, so prefer the same one.
		found := -1
		for i := range neighbors {
			if neighbors[i].RouterID == id && (found < 0 || neighbors[i].Family == family) {
				found = i
			}
		}
		if found < 0 {
			found = len(neighbors)
			neighbors = append(neighbors, LDPNeighbor{Family: family, RouterID: id, State: "heard", Sources: []string{}})
		}
		known := false
		for _, other := range neighbors[found].Sources {
			known = known || other == source
		}
		if !known {
			neighbors[found].Sources = append(neighbors[found].Sources, source)
		}
	}
	return neighbors, nil
}

func (c *Client) showLDPTable(ctx context.Context, table string, row *regexp.Regexp) ([][]string, error) {
	text, err := c.Show(ctx, []string{"mpls", "ldp", table})
	if err != nil {
		return nil, err
	}
	matches := [][]string{}
	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "AF ") {
			continue
		}
		match := row.FindStringSubmatch(line)
		if match == nil {
			return nil, fmt.Errorf("vyos: unexpected LDP %s: %q", table, line)
		}
		matches = append(matches, match)
	}
	return matches, nil
}

// CountLDPLabels returns how many labels from LDP the router forwards packets
// by. VyOS lists them all, so only ask for it on request.
func (c *Client) CountLDPLabels(ctx context.Context) (int, error) {
	text, err := c.Show(ctx, []string{"mpls", "table"})
	if err != nil {
		return 0, err
	}
	if text = strings.TrimSpace(text); text != "" && !strings.HasPrefix(text, "Inbound") {
		return 0, fmt.Errorf("vyos: unexpected MPLS table: %.80q", text)
	}
	// A label has a row for each of its next hops.
	labels := map[string]bool{}
	for _, match := range mplsLabelPattern.FindAllStringSubmatch(text, -1) {
		labels[match[1]] = true
	}
	return len(labels), nil
}

// ShowSRv6Locators returns no locators if there are none.
func (c *Client) ShowSRv6Locators(ctx context.Context) ([]SRv6Locator, error) {
	text, err := c.Show(ctx, []string{"segment-routing", "srv6", "locator"})
	if err != nil {
		return nil, err
	}
	locators := []SRv6Locator{}
	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)
		if line == "" || line == "Locator:" || strings.HasPrefix(line, "Name ") || strings.HasPrefix(line, "---") {
			continue
		}
		match := srv6LocatorPattern.FindStringSubmatch(line)
		if match == nil {
			return nil, fmt.Errorf("vyos: unexpected SRv6 locator: %q", line)
		}
		locators = append(locators, SRv6Locator{Name: match[1], Prefix: match[2], Up: match[3] == "Up"})
	}
	return locators, nil
}

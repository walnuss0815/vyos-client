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
	// State is "connected", "connecting", "heard" without any session, or
	// "unknown" if VyOS shows the session in a way that isn't known here.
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
	sessions, err := c.showLDPTable(ctx, "neighbor")
	if err != nil {
		return nil, err
	}
	discovered, err := c.showLDPTable(ctx, "discovery")
	if err != nil {
		return nil, err
	}

	neighbors := []LDPNeighbor{}
	for _, row := range sessions {
		words := strings.Fields(row)
		if len(words) < 2 || !strings.HasPrefix(words[0], "ipv") {
			continue
		}
		neighbor := LDPNeighbor{Family: words[0], RouterID: words[1], State: "unknown", Sources: []string{}}
		if match := ldpNeighborPattern.FindStringSubmatch(row); match != nil {
			neighbor.State = "connecting"
			if match[3] == "OPERATIONAL" {
				neighbor.State, neighbor.Uptime = "connected", match[4]
			}
		}
		neighbors = append(neighbors, neighbor)
	}
	for _, row := range discovered {
		match := ldpDiscoveryPattern.FindStringSubmatch(row)
		if match == nil {
			continue
		}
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

// showLDPTable returns the rows of a table. After an address with more than 15
// characters, the rest of its row is in a line of its own.
func (c *Client) showLDPTable(ctx context.Context, table string) ([]string, error) {
	text, err := c.Show(ctx, []string{"mpls", "ldp", table})
	if err != nil {
		return nil, err
	}
	if text = strings.TrimSpace(text); text == "" {
		return nil, nil
	}
	if !strings.HasPrefix(text, "AF ") {
		return nil, fmt.Errorf("vyos: unexpected LDP %s: %.80q", table, text)
	}
	rows := []string{}
	for _, line := range strings.Split(text, "\n")[1:] {
		row := strings.TrimSpace(line)
		switch {
		case row == "":
		case strings.HasPrefix(line, strings.Repeat(" ", 20)) && len(rows) > 0:
			rows[len(rows)-1] += " " + row
		default:
			rows = append(rows, row)
		}
	}
	return rows, nil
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

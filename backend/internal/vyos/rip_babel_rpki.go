package vyos

import (
	"context"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// RIPNeighbor is a router that sends RIP or RIPng packets to this one.
type RIPNeighbor struct {
	Address string `json:"address"`
	// BadPackets counts the packets that were refused, for example for a wrong
	// password, and BadRoutes the routes in others.
	BadPackets int64 `json:"badPackets"`
	BadRoutes  int64 `json:"badRoutes"`
	// LastHeard is how long ago the last packet came, as the router writes it:
	// "00:00:04". Refused ones count too.
	LastHeard string `json:"lastHeard"`
}

// BabelNeighbor is another router that speaks Babel.
type BabelNeighbor struct {
	Address   string `json:"address"`
	Interface string `json:"interface"`
	// State is "connected", "oneWay" if the neighbor doesn't hear this router,
	// or "lost" if it was silent for a while.
	State string `json:"state"`
	// Cost of sending to the neighbor.
	Cost int64 `json:"cost"`
	// RTT is the round trip in milliseconds, or 0 if it isn't measured.
	RTT float64 `json:"rtt"`
}

// RPKIConnection is a cache server that the router gets its data from now.
type RPKIConnection struct {
	Host string `json:"host"`
	Port string `json:"port"`
}

var (
	ripSourcePattern = regexp.MustCompile(`(?m)^ +(\S+)\s+(\d+)\s+(\d+)\s+\d+\s+(\d\S*|never)\s*$`)

	babelNeighborPattern = regexp.MustCompile(
		`^Neighbour (\S+) dev (\S+) reach ([0-9a-f]+) rxcost \d+ txcost (\d+) rtt ([\d.]+) rttcost \d+( \(down\))?\.$`)

	rpkiCachePattern = regexp.MustCompile(`^rpki (?:tcp|ssh) cache (\S+) (\d+) pref \d+( \(connected\))?$`)
)

// ShowRIPNeighbors returns ErrNotConfigured if RIP doesn't run.
func (c *Client) ShowRIPNeighbors(ctx context.Context) ([]RIPNeighbor, error) {
	return c.showRIPSources(ctx, "ip", "rip")
}

// ShowRIPngNeighbors is ShowRIPNeighbors for RIPng.
func (c *Client) ShowRIPngNeighbors(ctx context.Context) ([]RIPNeighbor, error) {
	return c.showRIPSources(ctx, "ipv6", "ripng")
}

func (c *Client) showRIPSources(ctx context.Context, family, protocol string) ([]RIPNeighbor, error) {
	text, err := c.Show(ctx, []string{family, protocol, "status"})
	if err != nil {
		return nil, err
	}
	if strings.HasSuffix(strings.TrimSpace(text), "instance not found") {
		return nil, ErrNotConfigured
	}
	//   Routing Information Sources:
	//     Gateway          BadPackets BadRoutes  Distance Last Update
	//     192.0.2.2                 0         0       120    00:00:04
	_, sources, found := strings.Cut(text, "Routing Information Sources:")
	_, sources, hasHeader := strings.Cut(sources, "Last Update")
	if !found || !hasHeader {
		return nil, fmt.Errorf("vyos: unexpected %s status", protocol)
	}
	sources, _, _ = strings.Cut(sources, "Distance:")

	neighbors := []RIPNeighbor{}
	// RIPng writes the address into a line of its own.
	for _, match := range ripSourcePattern.FindAllStringSubmatch(sources, -1) {
		packets, _ := strconv.ParseInt(match[2], 10, 64)
		routes, _ := strconv.ParseInt(match[3], 10, 64)
		neighbors = append(neighbors, RIPNeighbor{Address: match[1], BadPackets: packets, BadRoutes: routes, LastHeard: match[4]})
	}
	return neighbors, nil
}

// ShowBabelNeighbors returns no neighbors if Babel doesn't run.
func (c *Client) ShowBabelNeighbors(ctx context.Context) ([]BabelNeighbor, error) {
	text, err := c.Show(ctx, []string{"babel", "neighbor"})
	if err != nil {
		return nil, err
	}
	neighbors := []BabelNeighbor{}
	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		match := babelNeighborPattern.FindStringSubmatch(line)
		if match == nil {
			return nil, fmt.Errorf("vyos: unexpected Babel neighbor: %q", line)
		}
		neighbor := BabelNeighbor{Address: match[1], Interface: match[2], State: "connected"}
		neighbor.Cost, _ = strconv.ParseInt(match[4], 10, 64)
		neighbor.RTT, _ = strconv.ParseFloat(match[5], 64)
		switch {
		case strings.Trim(match[3], "0") == "" || match[6] != "":
			neighbor.State = "lost"
		case neighbor.Cost >= 0xffff:
			neighbor.State = "oneWay"
		}
		neighbors = append(neighbors, neighbor)
	}
	return neighbors, nil
}

// ShowRPKIConnections returns the cache servers that the router, or one of its
// VRFs, is connected to. There is at most one, unless several have the same
// preference.
func (c *Client) ShowRPKIConnections(ctx context.Context, vrf string) ([]RPKIConnection, error) {
	path := []string{"rpki", "cache-connection"}
	if vrf != "" {
		path = append(path, "vrf", vrf)
	}
	text, err := c.Show(ctx, path)
	if err != nil {
		return nil, err
	}
	connections := []RPKIConnection{}
	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "Connected to group") || strings.HasPrefix(line, "No connection to RPKI cache") {
			continue
		}
		match := rpkiCachePattern.FindStringSubmatch(line)
		if match == nil {
			return nil, fmt.Errorf("vyos: unexpected RPKI cache connection: %q", line)
		}
		if match[3] != "" {
			connections = append(connections, RPKIConnection{Host: match[1], Port: match[2]})
		}
	}
	return connections, nil
}

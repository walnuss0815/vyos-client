package vyos

import (
	"context"
	"errors"
	"net/netip"
	"strings"
	"time"
)

// AddressConnection is a connection that the router tracks. This is personal
// data: don't log it.
type AddressConnection struct {
	Protocol string `json:"protocol"`
	// State is empty for protocols without one, such as UDP.
	State string `json:"state"`
	// Source and Destination are as the first packet had them, with the port
	// if the protocol has one.
	Source      string `json:"source"`
	Destination string `json:"destination"`
	// The ones after NAT are missing if it changes nothing.
	TranslatedSource      string `json:"translatedSource,omitempty"`
	TranslatedDestination string `json:"translatedDestination,omitempty"`
}

// AddressConnections are those of one address.
type AddressConnections struct {
	// Tracked is how many connections of the same address family the router
	// tracks altogether.
	Tracked int `json:"tracked"`
	// Total is how many of them are of the address. Connections has only the
	// first.
	Total       int                 `json:"total"`
	Connections []AddressConnection `json:"connections"`
}

// ConnectionsTimeout leaves the server, which has a minute for its answer, the
// time to filter a long list.
const ConnectionsTimeout = 50 * time.Second

var errUnknownConnectionTable = errors.New("vyos: unexpected answer for the connections")

// ShowConnectionsOf returns up to limit connections from, to or translated to
// an address. VyOS can only list all of them.
func (c *Client) ShowConnectionsOf(ctx context.Context, address netip.Addr, limit int) (*AddressConnections, error) {
	address = address.Unmap()
	family := "ipv4"
	if address.Is6() {
		family = "ipv6"
	}
	rows, err := c.showConnectionTable(ctx, family)
	if err != nil {
		return nil, err
	}
	result := &AddressConnections{Tracked: len(rows), Connections: []AddressConnection{}}
	for _, row := range rows {
		protocol := row["Protocol"]
		source, isSource := connectionEnd(row["Original src"], protocol, address)
		destination, isDestination := connectionEnd(row["Original dst"], protocol, address)
		// The answers come from the translated destination and go to the
		// translated source.
		newDestination, isNewDestination := connectionEnd(row["Reply src"], protocol, address)
		newSource, isNewSource := connectionEnd(row["Reply dst"], protocol, address)
		if !isSource && !isDestination && !isNewDestination && !isNewSource {
			continue
		}
		result.Total++
		if len(result.Connections) == limit {
			continue
		}
		connection := AddressConnection{Protocol: protocol, State: row["State"], Source: source, Destination: destination}
		if newSource != source {
			connection.TranslatedSource = newSource
		}
		if newDestination != destination {
			connection.TranslatedDestination = newDestination
		}
		result.Connections = append(result.Connections, connection)
	}
	return result, nil
}

// showConnectionTable returns all connections that the router tracks for "ipv4"
// or "ipv6".
func (c *Client) showConnectionTable(ctx context.Context, family string) ([]map[string]string, error) {
	out, err := c.ShowWithTimeout(ctx, []string{"conntrack", "table", family}, ConnectionsTimeout)
	if err != nil {
		return nil, withoutOutput(err, "the connections")
	}
	if strings.TrimSpace(out) == "Entries not found" {
		return nil, nil
	}
	// 2025.11 has other columns than later versions, but these are the same.
	rows, ok := parseKnownTable(out, "Original src", "Original dst", "Reply src", "Reply dst", "Protocol", "State")
	if !ok {
		return nil, errUnknownConnectionTable
	}
	return rows, nil
}

// connectionEnd returns one end of a connection to show, and whether it is
// address. VyOS writes "2001:db8::1:443" for a port of an IPv6 address, which
// would also be an address without a port, so the protocol decides.
func connectionEnd(text, protocol string, address netip.Addr) (string, bool) {
	host, port := text, ""
	switch protocol {
	case "tcp", "udp", "udplite", "sctp", "dccp":
		if i := strings.LastIndexByte(text, ':'); i >= 0 {
			host, port = text[:i], text[i+1:]
		}
	}
	parsed, err := netip.ParseAddr(host)
	if err != nil {
		return text, false
	}
	if parsed.Is6() && port != "" {
		text = "[" + host + "]:" + port
	}
	return text, parsed.Unmap() == address
}

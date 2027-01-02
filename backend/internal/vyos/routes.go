package vyos

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/netip"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// RouteFamily selects IPv4 or IPv6 for ShowRoutes.
type RouteFamily string

const (
	RouteFamilyIPv4 RouteFamily = "inet"
	RouteFamilyIPv6 RouteFamily = "inet6"
)

// Route is one routing table entry, sourced from FRR (VyOS's routing
// daemon) via `show ip route json` / `show ipv6 route json`.
type Route struct {
	Prefix   string         `json:"prefix"`
	Protocol string         `json:"protocol"` // "static" | "connected" | "bgp" | "ospf" | ...
	Selected bool           `json:"selected"`
	Distance int            `json:"distance"`
	Metric   int            `json:"metric"`
	Uptime   string         `json:"uptime,omitempty"`
	Nexthops []RouteNexthop `json:"nexthops"`
}

// RouteNexthop is one next-hop of a route (a route can have more than
// one under ECMP).
type RouteNexthop struct {
	IP                string `json:"ip,omitempty"`
	InterfaceName     string `json:"interfaceName,omitempty"`
	Active            bool   `json:"active"`
	DirectlyConnected bool   `json:"directlyConnected,omitempty"`
}

// routeEntryJSON mirrors the fields we read from a single FRR route
// entry. VyOS's op-mode framework (vyos.opmode.run, when a command's
// --raw/json output is requested) recursively converts response keys
// to snake_case before printing them (see the `decamelize` step in
// vyos-1x's python/vyos/opmode.py) - so a field FRR itself calls
// "interfaceName" is expected to arrive here as "interface_name". We
// also tolerate the field appearing in its original FRR camelCase, in
// case a given path bypasses that normalization step (e.g. a vtysh
// passthrough command) - this is genuinely unverified against a real
// router as of writing; see ShowRoutes's doc comment.
type routeEntryJSON struct {
	Prefix   string `json:"prefix"`
	Protocol string `json:"protocol"`
	Selected bool   `json:"selected"`
	Distance int    `json:"distance"`
	Metric   int    `json:"metric"`
	Uptime   string `json:"uptime"`
	Nexthops []struct {
		IP                     string `json:"ip"`
		InterfaceName          string `json:"interfaceName"`
		InterfaceNameSnake     string `json:"interface_name"`
		Active                 bool   `json:"active"`
		DirectlyConnected      bool   `json:"directlyConnected"`
		DirectlyConnectedSnake bool   `json:"directly_connected"`
	} `json:"nexthops"`
}

func (e routeEntryJSON) toRoute() Route {
	nexthops := make([]RouteNexthop, 0, len(e.Nexthops))
	for _, n := range e.Nexthops {
		iface := n.InterfaceName
		if iface == "" {
			iface = n.InterfaceNameSnake
		}
		nexthops = append(nexthops, RouteNexthop{
			IP:                n.IP,
			InterfaceName:     iface,
			Active:            n.Active,
			DirectlyConnected: n.DirectlyConnected || n.DirectlyConnectedSnake,
		})
	}
	return Route{
		Prefix:   e.Prefix,
		Protocol: e.Protocol,
		Selected: e.Selected,
		Distance: e.Distance,
		Metric:   e.Metric,
		Uptime:   e.Uptime,
		Nexthops: nexthops,
	}
}

// As in VyOS, except that a name can't start with "-" here.
var vrfNamePattern = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_-]{0,14}$`)

// IsVRFName reports whether ShowRoutes accepts the name of the VRF.
func IsVRFName(name string) bool {
	return vrfNamePattern.MatchString(name)
}

// ShowRoutes returns the routing table for the given address family and
// VRF ("" for the routes outside of any VRF), sourced from `show ip route json` (RouteFamilyIPv4) or
// `show ipv6 route json` (RouteFamilyIPv6).
//
// The exact JSON shape of this command's output could not be fully
// confirmed by reading vyos-1x's source alone: route.py's own --raw
// mode (vyos-1x/src/op_mode/route.py) produces a flat array of route
// entries with snake_case keys (via vyos.opmode's normalization), but
// "show ip route" may instead be wired through a generic vtysh
// passthrough (confirmed for "show ip route table <n>" specifically,
// via vtysh_wrapper.sh) that would return FRR's native camelCase JSON
// nested in a map keyed by prefix instead. This parses either shape:
// a top-level array is used as-is; a top-level object is flattened
// (its map keys become each entry's Prefix, for entries that don't
// already carry one). This should be validated against a real router
// and simplified once confirmed.
func (c *Client) ShowRoutes(ctx context.Context, family RouteFamily, vrf string) ([]Route, error) {
	familyWord := "ip"
	if family == RouteFamilyIPv6 {
		familyWord = "ipv6"
	}
	path := []string{familyWord, "route", "json"}
	if vrf != "" {
		if !IsVRFName(vrf) {
			return nil, fmt.Errorf("vyos: invalid VRF name %q", vrf)
		}
		path = []string{familyWord, "route", "vrf", vrf, "json"}
	}
	var out []Route
	err := c.showStream(ctx, c.httpClient, path, func(text io.Reader) (err error) {
		out, err = decodeRoutes(text)
		if err != nil {
			err = fmt.Errorf("vyos: decoding %s routes: %w", familyWord, err)
		}
		return err
	})
	return out, err
}

// decodeRoutes reads one route at a time, because a router can have 100,000
// of them.
func decodeRoutes(text io.Reader) ([]Route, error) {
	dec := json.NewDecoder(text)
	start, err := dec.Token()
	if err != nil {
		return nil, err
	}
	out := []Route{}
	switch start {
	case json.Delim('['):
		for dec.More() {
			var e routeEntryJSON
			if err := dec.Decode(&e); err != nil {
				return nil, err
			}
			out = append(out, e.toRoute())
		}
	case json.Delim('{'):
		for dec.More() {
			prefix, err := dec.Token()
			if err != nil {
				return nil, err
			}
			var entries []routeEntryJSON
			if err := dec.Decode(&entries); err != nil {
				return nil, err
			}
			for _, e := range entries {
				r := e.toRoute()
				if r.Prefix == "" {
					r.Prefix = prefix.(string)
				}
				out = append(out, r)
			}
		}
	default:
		return nil, fmt.Errorf("unexpected %v", start)
	}
	if _, err := dec.Token(); err != nil {
		return nil, err
	}
	return out, nil
}

// KernelRoute is an IPv4 route that something else than FRR has added, such
// as VyOS's check of failover routes.
type KernelRoute struct {
	Prefix    string `json:"prefix"`
	Gateway   string `json:"gateway"`
	Interface string `json:"interface"`
	Metric    int    `json:"metric"`
	// Selected is whether it is the one in use for its prefix.
	Selected bool `json:"selected"`
}

// Such as "K>* 0.0.0.0/0 [0/1] via 192.0.2.1, eth1 onlink, weight 1, 00:00:14".
var kernelRoutePattern = regexp.MustCompile(`(?m)^K(>?)\W+(\S+) \[\d+/(\d+)\] via ([\d.]+), ([^\s,]+)( inactive)?`)

// ShowKernelRoutes returns the IPv4 kernel routes with a gateway of a VRF, or
// with "" those outside of any VRF. VyOS has no JSON for them alone, and all
// routes can be the whole internet.
func (c *Client) ShowKernelRoutes(ctx context.Context, vrf string) ([]KernelRoute, error) {
	path := []string{"ip", "route", "kernel"}
	if vrf != "" {
		if !IsVRFName(vrf) {
			return nil, fmt.Errorf("vyos: invalid VRF name %q", vrf)
		}
		path = []string{"ip", "route", "vrf", vrf, "kernel"}
	}
	text, err := c.Show(ctx, path)
	if err != nil {
		return nil, err
	}

	out := []KernelRoute{}
	for _, m := range kernelRoutePattern.FindAllStringSubmatch(text, -1) {
		metric, err := strconv.Atoi(m[3])
		if err != nil || m[6] != "" {
			continue
		}
		out = append(out, KernelRoute{Prefix: m[2], Gateway: m[4], Interface: m[5], Metric: metric, Selected: m[1] != ""})
	}
	return out, nil
}

// Such as "  * 192.0.2.1, via eth0, weight 1". The one behind a recursive
// gateway has more spaces after the star.
var gatewayPattern = regexp.MustCompile(`(?m)^\s+(?:\*\s+)?([\d.]+), via `)

var routeEntryPattern = regexp.MustCompile(`(?m)^Routing entry for (\S+)`)

// ShowDefaultGateways returns the IPv4 gateways of the default route outside
// of any VRF, wherever it comes from.
func (c *Client) ShowDefaultGateways(ctx context.Context) ([]string, error) {
	text, err := c.Show(ctx, []string{"ip", "route", "0.0.0.0/0"})
	if err != nil {
		return nil, err
	}
	return parseGateways(text), nil
}

// RouteTo is what `show ip route <address>` says about the way to an address
// in the default VRF.
type RouteTo struct {
	// Network is the destination of the route, or "" if there is none.
	Network string
	// Gateways are its IPv4 gateways.
	Gateways []string
	// Interface is the one that the route leaves through. Only if it is certain
	// that there is exactly one: see routeInterface.
	Interface string
}

// ShowRouteTo asks for the route that leads to an address outside of any VRF.
// Policy routes aren't in this table, so a packet can take another way.
func (c *Client) ShowRouteTo(ctx context.Context, address netip.Addr) (RouteTo, error) {
	family := "ip"
	if address.Is6() {
		family = "ipv6"
	}
	text, err := c.Show(ctx, []string{family, "route", address.WithZone("").String()})
	if err != nil {
		return RouteTo{}, err
	}
	route := RouteTo{Gateways: parseGateways(text), Interface: routeInterface(text)}
	if m := routeEntryPattern.FindStringSubmatch(text); m != nil {
		route.Network = m[1]
	}
	return route, nil
}

// The nexthops that are in use start with a star. FRR writes them the same way
// for IPv4 and IPv6 in all versions of 10.2 to the current one (zebra_vty.c,
// show_nexthop_detail_helper): "  * 192.0.2.1, via eth0, weight 1", or
// "  * directly connected, eth0, weight 1". One that leaves another VRF has
// "(vrf name)" behind the interface, and a blackhole says "unreachable".
var (
	usedNexthopPattern = regexp.MustCompile(`(?m)^  \*\s+(.*)$`)
	viaPattern         = regexp.MustCompile(`^[0-9a-fA-F:.]+, via ([^\s,(]+)`)
	directPattern      = regexp.MustCompile(`^directly connected, ([^\s,(]+)`)
)

// routeInterface returns the interface that all used nexthops of the route
// leave through, or "" if there is none, more than one, a nexthop that the
// text doesn't show in a known form, or the route is a local one.
func routeInterface(text string) string {
	// A local route is for an address of the router itself: the client is this router.
	if strings.Contains(text, `Known via "local"`) {
		return ""
	}
	found := ""
	for _, m := range usedNexthopPattern.FindAllStringSubmatch(text, -1) {
		nexthop := m[1]
		sub := viaPattern.FindStringSubmatch(nexthop)
		if sub == nil {
			sub = directPattern.FindStringSubmatch(nexthop)
		}
		// FRR writes "unknown" for an index that it can't name.
		if sub == nil || sub[1] == "unknown" || strings.Contains(nexthop, "(vrf ") {
			return ""
		}
		if found != "" && found != sub[1] {
			return ""
		}
		found = sub[1]
	}
	return found
}

func parseGateways(text string) []string {
	gateways := []string{}
	for _, m := range gatewayPattern.FindAllStringSubmatch(text, -1) {
		if !slices.Contains(gateways, m[1]) {
			gateways = append(gateways, m[1])
		}
	}
	return gateways
}

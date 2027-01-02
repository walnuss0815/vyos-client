package api

import (
	"errors"
	"net"
	"net/http"
	"net/netip"
	"regexp"
	"sync"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type neighborsResponse struct {
	Neighbors []vyos.Neighbor `json:"neighbors"`
}

func (s *Server) handleNeighbors(w http.ResponseWriter, r *http.Request) {
	family := r.PathValue("family")
	if !vyos.IsNeighborFamily(family) {
		writeError(w, http.StatusNotFound, "unknown address family")
		return
	}
	neighbors, err := s.VyOS.ShowNeighbors(r.Context(), family)
	if err != nil {
		s.handleVyOSError(w, "fetching the neighbors", err)
		return
	}
	for i := range neighbors {
		neighbors[i].Vendor = s.Options.Vendor(neighbors[i].MACAddress)
	}
	writeJSON(w, http.StatusOK, neighborsResponse{Neighbors: neighbors})
}

type accessAddressesResponse struct {
	// Client is where the request comes from: the user's device, unless there
	// is a proxy or NAT in between.
	Client string `json:"client"`
	// ClientRoute is the network of the route to the client.
	ClientRoute    string   `json:"clientRoute"`
	ClientGateways []string `json:"clientGateways"`
	// ClientInterface is the interface of that route, only if it is certain:
	// exactly one, in the configuration, and no VRF, proxy or other doubt.
	ClientInterface string `json:"clientInterface,omitempty"`
	// Gateways are those of the default route.
	Gateways []string `json:"gateways"`
	// Incomplete is whether VyOS didn't tell a part of it.
	Incomplete bool `json:"incomplete"`
	// Proxied is whether the request says that it passed a proxy. Then the
	// client is the proxy, and its route says nothing about the user.
	Proxied bool `json:"proxied"`
	// AppPort is where this app listens, which can be another port than in the
	// address bar.
	AppPort int `json:"appPort,omitempty"`
	// APIReach and APIPort are where the API of VyOS is for this app, without its
	// host: see reachOf.
	APIReach string `json:"apiReach"`
	APIPort  int    `json:"apiPort"`
}

const (
	// reachLocal is this host: with the network of the host, the router itself.
	reachLocal = "local"
	// reachLink is a network of this host, such as that of a container. No other
	// router is in between.
	reachLink = "link"
	// reachRouted is anywhere else, or not known, such as for a name.
	reachRouted = "routed"
)

// reachOf tells how this app gets to a host, from the addresses of its own.
func reachOf(host string, own []net.Addr) string {
	ip := net.ParseIP(host)
	if host == "localhost" || ip.IsLoopback() {
		return reachLocal
	}
	for _, address := range own {
		if network, ok := address.(*net.IPNet); ok && ip != nil && network.Contains(ip) {
			return reachLink
		}
	}
	return reachRouted
}

// isProxied tells whether a proxy has touched the request. Only that the
// headers are there counts: what they say can be made up by anybody.
func isProxied(r *http.Request) bool {
	for _, header := range []string{"X-Forwarded-For", "Forwarded", "Via"} {
		if len(r.Header.Values(header)) > 0 {
			return true
		}
	}
	return false
}

// handleAccessAddresses returns the addresses that must stay reachable, or the
// user loses this app or the router its internet access.
func (s *Server) handleAccessAddresses(w http.ResponseWriter, r *http.Request) {
	res := accessAddressesResponse{ClientGateways: []string{}, Gateways: []string{}, Proxied: isProxied(r)}
	apiHost, apiPort := s.VyOS.Endpoint()
	// Without them, the API counts as far away.
	own, _ := net.InterfaceAddrs()
	res.APIReach, res.APIPort = reachOf(apiHost, own), apiPort
	if local, ok := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr); ok {
		res.AppPort = local.Port
	}
	var wg sync.WaitGroup
	var gatewaysErr, routeErr error
	wg.Go(func() {
		var gateways []string
		if gateways, gatewaysErr = s.VyOS.ShowDefaultGateways(r.Context()); gatewaysErr == nil {
			res.Gateways = gateways
		}
	})
	var route vyos.RouteTo
	// What the interface of the route needs, asked at the same time as the route.
	var hasVRF bool
	var vrfErr, treeErr error
	var tree any
	if peer, err := netip.ParseAddrPort(r.RemoteAddr); err == nil {
		client := peer.Addr().Unmap().WithZone("")
		res.Client = client.String()
		wg.Go(func() { route, routeErr = s.VyOS.ShowRouteTo(r.Context(), client) })
		if namesInterface(client, res.Proxied) {
			wg.Go(func() { hasVRF, vrfErr = s.VyOS.Exists(r.Context(), []string{"vrf", "name"}) })
			wg.Go(func() { tree, treeErr = s.VyOS.ShowConfig(r.Context(), []string{"interfaces"}) })
		}
	}
	wg.Wait()

	if routeErr == nil {
		res.ClientRoute, res.ClientGateways = route.Network, route.Gateways
		// A VRF: the route was only looked up in the default VRF, and the request can
		// come through any other.
		if vrfErr == nil && !hasVRF && treeErr == nil && isConfiguredInterface(tree, route.Interface) {
			res.ClientInterface = route.Interface
		}
	}

	err := errors.Join(gatewaysErr, routeErr)
	if errors.Is(err, vyos.ErrCommitRunning) {
		s.handleVyOSError(w, "fetching the routes for the access", err)
		return
	}
	if err != nil {
		// The client alone is still worth a warning.
		s.Logger.Warn("fetching the routes for the access failed", "error", err)
		res.Incomplete = true
	}
	writeJSON(w, http.StatusOK, res)
}

// namesInterface tells whether the route to a client can say which interface the
// user is connected through. Not behind a proxy, where the client is the proxy.
// Not for a loopback client, such as an SSH tunnel of a container with the network
// of the host, where the route to it is the default one, and not for a link-local
// one, which every interface has.
func namesInterface(client netip.Addr, proxied bool) bool {
	return !proxied && !client.IsLoopback() && !client.IsLinkLocalUnicast()
}

// A VRRP group with rfc3768-compatibility has an interface of its own, such as
// eth0v10v4 (older versions: eth0v10), which carries its addresses.
var vrrpInterfacePattern = regexp.MustCompile(`^(.+?)v\d+(?:v[46])?$`)

// isConfiguredInterface looks for an interface, VLAN or virtual VRRP interface in
// the configuration below "interfaces".
func isConfiguredInterface(tree any, name string) bool {
	types, _ := tree.(map[string]any)
	for _, list := range types {
		interfaces, _ := list.(map[string]any)
		if configuredIn(interfaces, "", name) {
			return true
		}
		if m := vrrpInterfacePattern.FindStringSubmatch(name); m != nil && configuredIn(interfaces, "", m[1]) {
			return true
		}
	}
	return false
}

// configuredIn searches the interfaces of one type, and the VLANs below them.
func configuredIn(interfaces map[string]any, prefix, name string) bool {
	for key, raw := range interfaces {
		if prefix+key == name {
			return true
		}
		node, _ := raw.(map[string]any)
		for _, vlan := range []string{"vif", "vif-s", "vif-c"} {
			vlans, _ := node[vlan].(map[string]any)
			if configuredIn(vlans, prefix+key+".", name) {
				return true
			}
		}
	}
	return false
}

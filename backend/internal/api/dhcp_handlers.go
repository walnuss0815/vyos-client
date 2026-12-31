package api

import (
	"context"
	"errors"
	"net"
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type dhcpLeaseResponse struct {
	IPAddress  string `json:"ipAddress"`
	MACAddress string `json:"macAddress"`
	Vendor     string `json:"vendor,omitempty"`
	State      string `json:"state"`
	LeaseStart string `json:"leaseStart"`
	LeaseEnd   string `json:"leaseEnd"`
	Remaining  string `json:"remaining"`
	Pool       string `json:"pool"`
	Hostname   string `json:"hostname"`
	Origin     string `json:"origin"`
	// Subnet is the configured `service dhcp-server shared-network-name
	// <pool> subnet <subnet>` CIDR this lease's address falls under,
	// resolved server-side (see resolveDHCPSubnet) - the frontend needs
	// it to build the right config path for "make static", without
	// having to fetch and search the DHCP config tree itself. Empty if
	// it couldn't be resolved (e.g. no configured subnet actually
	// contains this address, which can legitimately happen for a
	// relayed or HA-remote-origin lease) - the frontend treats that as
	// "make static" being unavailable for this lease.
	Subnet string `json:"subnet,omitempty"`
}

type dhcpLeasesResponse struct {
	Leases []dhcpLeaseResponse `json:"leases"`
}

// handleDHCPLeases returns the leases of the DHCP server in ?vrf=..., or of the
// router's own.
func (s *Server) handleDHCPLeases(w http.ResponseWriter, r *http.Request) {
	vrf := r.URL.Query().Get("vrf")
	if vrf != "" && !vyos.IsVRFName(vrf) {
		writeError(w, http.StatusBadRequest, "invalid VRF name")
		return
	}

	leases, err := s.VyOS.ShowDHCPLeases(r.Context(), vrf)
	if err != nil {
		s.handleVyOSError(w, "fetching DHCP leases", err)
		return
	}

	// A failure resolving subnets isn't fatal to the leases response -
	// it just means every lease's Subnet is left empty, degrading
	// "make static" to unavailable rather than failing the whole page.
	subnetsByPool, err := s.dhcpSubnetsByPool(r.Context(), vrf)
	if errors.Is(err, vyos.ErrCommitRunning) {
		s.handleVyOSError(w, "fetching DHCP subnets", err)
		return
	}

	out := make([]dhcpLeaseResponse, 0, len(leases))
	for _, l := range leases {
		out = append(out, dhcpLeaseResponse{
			IPAddress:  l.IPAddress,
			MACAddress: l.MACAddress,
			Vendor:     s.Options.Vendor(l.MACAddress),
			State:      l.State,
			LeaseStart: l.LeaseStart,
			LeaseEnd:   l.LeaseEnd,
			Remaining:  l.Remaining,
			Pool:       l.Pool,
			Hostname:   l.Hostname,
			Origin:     l.Origin,
			Subnet:     resolveDHCPSubnet(subnetsByPool[l.Pool], l.IPAddress),
		})
	}
	writeJSON(w, http.StatusOK, dhcpLeasesResponse{Leases: out})
}

// dhcpSubnetsByPool reads `service dhcp-server shared-network-name` of a VRF,
// or with "" of the router itself, and
// returns each pool's (shared-network's) configured subnet CIDRs, for
// resolveDHCPSubnet to match a lease's IP against, or nil if nothing is
// configured.
func (s *Server) dhcpSubnetsByPool(ctx context.Context, vrf string) (map[string][]string, error) {
	path := []string{"service", "dhcp-server", "shared-network-name"}
	if vrf != "" {
		path = append([]string{"vrf", "name", vrf}, path...)
	}
	tree, err := s.VyOS.ShowConfig(ctx, path)
	if err != nil {
		return nil, err
	}
	pools, ok := tree.(map[string]any)
	if !ok {
		return nil, nil
	}
	out := make(map[string][]string, len(pools))
	for pool, poolConfig := range pools {
		poolMap, ok := poolConfig.(map[string]any)
		if !ok {
			continue
		}
		subnets, ok := poolMap["subnet"].(map[string]any)
		if !ok {
			continue
		}
		for cidr := range subnets {
			out[pool] = append(out[pool], cidr)
		}
	}
	return out, nil
}

// resolveDHCPSubnet picks which of a pool's configured subnets
// contains ip - the target subnet for a "make static" mapping. Skips
// the containment check entirely when there's exactly one subnet (the
// common case, and the only case a nil/unparseable ip still resolves
// correctly for), and returns "" if no configured subnet actually
// contains the address.
func resolveDHCPSubnet(subnets []string, ip string) string {
	if len(subnets) == 1 {
		return subnets[0]
	}
	addr := net.ParseIP(ip)
	if addr == nil {
		return ""
	}
	for _, cidr := range subnets {
		_, ipNet, err := net.ParseCIDR(cidr)
		if err != nil {
			continue
		}
		if ipNet.Contains(addr) {
			return cidr
		}
	}
	return ""
}

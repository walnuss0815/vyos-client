package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type dhcpv6LeasesResponse struct {
	Leases []vyos.DHCPv6Lease `json:"leases"`
}

// handleDHCPv6Leases returns the leases of the DHCPv6 server in ?vrf=..., or of
// the router's own.
func (s *Server) handleDHCPv6Leases(w http.ResponseWriter, r *http.Request) {
	vrf := r.URL.Query().Get("vrf")
	if vrf != "" && !vyos.IsVRFName(vrf) {
		writeError(w, http.StatusBadRequest, "invalid VRF name")
		return
	}
	leases, err := s.VyOS.ShowDHCPv6Leases(r.Context(), vrf)
	if err != nil {
		s.handleVyOSError(w, "fetching the DHCPv6 leases", err)
		return
	}
	for i := range leases {
		// A DUID has no vendor, Lookup only knows MAC addresses.
		leases[i].Vendor = s.Options.Vendor(leases[i].Device)
	}
	writeJSON(w, http.StatusOK, dhcpv6LeasesResponse{Leases: leases})
}

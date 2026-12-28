package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type dhcpv6LeasesResponse struct {
	Leases []vyos.DHCPv6Lease `json:"leases"`
}

func (s *Server) handleDHCPv6Leases(w http.ResponseWriter, r *http.Request) {
	leases, err := s.VyOS.ShowDHCPv6Leases(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the DHCPv6 leases", err)
		return
	}
	writeJSON(w, http.StatusOK, dhcpv6LeasesResponse{Leases: leases})
}

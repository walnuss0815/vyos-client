package api

import (
	"net/http"
	"net/netip"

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
	writeJSON(w, http.StatusOK, neighborsResponse{Neighbors: neighbors})
}

type accessAddressesResponse struct {
	// Client is where the request comes from: the user's device, unless there
	// is a proxy or NAT in between.
	Client   string   `json:"client"`
	Gateways []string `json:"gateways"`
}

// handleAccessAddresses returns the addresses that must stay reachable, or the
// user loses this app or the router its internet access.
func (s *Server) handleAccessAddresses(w http.ResponseWriter, r *http.Request) {
	gateways, err := s.VyOS.ShowDefaultGateways(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the default gateways", err)
		return
	}
	client := ""
	if peer, err := netip.ParseAddrPort(r.RemoteAddr); err == nil {
		client = peer.Addr().Unmap().WithZone("").String()
	}
	writeJSON(w, http.StatusOK, accessAddressesResponse{Client: client, Gateways: gateways})
}

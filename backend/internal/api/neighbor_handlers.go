package api

import (
	"errors"
	"net/http"
	"net/netip"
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
	// Gateways are those of the default route.
	Gateways []string `json:"gateways"`
	// Incomplete is whether VyOS didn't tell a part of it.
	Incomplete bool `json:"incomplete"`
}

// handleAccessAddresses returns the addresses that must stay reachable, or the
// user loses this app or the router its internet access.
func (s *Server) handleAccessAddresses(w http.ResponseWriter, r *http.Request) {
	res := accessAddressesResponse{ClientGateways: []string{}, Gateways: []string{}}
	var wg sync.WaitGroup
	var gatewaysErr, routeErr error
	wg.Go(func() {
		var gateways []string
		if gateways, gatewaysErr = s.VyOS.ShowDefaultGateways(r.Context()); gatewaysErr == nil {
			res.Gateways = gateways
		}
	})
	if peer, err := netip.ParseAddrPort(r.RemoteAddr); err == nil {
		client := peer.Addr().Unmap().WithZone("")
		res.Client = client.String()
		var gateways []string
		if res.ClientRoute, gateways, routeErr = s.VyOS.ShowRouteTo(r.Context(), client); routeErr == nil {
			res.ClientGateways = gateways
		}
	}
	wg.Wait()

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

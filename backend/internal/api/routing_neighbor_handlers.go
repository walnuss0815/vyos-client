package api

import (
	"context"
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// requestedVRF returns the name in ?vrf=..., or "" without one. If it is
// invalid, it has already answered the request, and ok is false.
func requestedVRF(w http.ResponseWriter, r *http.Request) (vrf string, ok bool) {
	vrf = r.URL.Query().Get("vrf")
	if vrf != "" && !vyos.IsVRFName(vrf) {
		writeError(w, http.StatusBadRequest, "invalid VRF name")
		return "", false
	}
	return vrf, true
}

type bgpNeighborsResponse struct {
	Neighbors []vyos.BGPNeighbor `json:"neighbors"`
}

type ospfNeighborsResponse struct {
	Neighbors []vyos.OSPFNeighbor `json:"neighbors"`
}

func (s *Server) handleBGPNeighbors(w http.ResponseWriter, r *http.Request) {
	neighbors, err := s.VyOS.ShowBGPNeighbors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the BGP neighbors", err)
		return
	}
	writeJSON(w, http.StatusOK, bgpNeighborsResponse{Neighbors: neighbors})
}

func (s *Server) handleOSPFNeighbors(w http.ResponseWriter, r *http.Request) {
	s.writeOSPFNeighbors(w, r, "fetching the OSPF neighbors", s.VyOS.ShowOSPFNeighbors)
}

func (s *Server) handleOSPFv3Neighbors(w http.ResponseWriter, r *http.Request) {
	s.writeOSPFNeighbors(w, r, "fetching the OSPFv3 neighbors", s.VyOS.ShowOSPFv3Neighbors)
}

// writeOSPFNeighbors answers with the neighbors in ?vrf=..., or those outside
// of any VRF.
func (s *Server) writeOSPFNeighbors(
	w http.ResponseWriter, r *http.Request, action string,
	show func(ctx context.Context, vrf string) ([]vyos.OSPFNeighbor, error),
) {
	vrf, ok := requestedVRF(w, r)
	if !ok {
		return
	}
	neighbors, err := show(r.Context(), vrf)
	if err != nil {
		s.handleVyOSError(w, action, err)
		return
	}
	writeJSON(w, http.StatusOK, ospfNeighborsResponse{Neighbors: neighbors})
}

type bfdSessionsResponse struct {
	Sessions []vyos.BFDSession `json:"sessions"`
}

func (s *Server) handleBFDSessions(w http.ResponseWriter, r *http.Request) {
	sessions, err := s.VyOS.ShowBFDSessions(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the BFD sessions", err)
		return
	}
	writeJSON(w, http.StatusOK, bfdSessionsResponse{Sessions: sessions})
}

func (s *Server) handleIGMPProxyStatus(w http.ResponseWriter, r *http.Request) {
	status, err := s.VyOS.ShowIGMPProxy(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the IGMP proxy status", err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (s *Server) handlePIMStatus(ipv6 bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		status, err := s.VyOS.ShowPIM(r.Context(), ipv6)
		if err != nil {
			s.handleVyOSError(w, "fetching the PIM status", err)
			return
		}
		writeJSON(w, http.StatusOK, status)
	}
}

type ripNeighborsResponse struct {
	Neighbors []vyos.RIPNeighbor `json:"neighbors"`
}

func (s *Server) handleRIPNeighbors(w http.ResponseWriter, r *http.Request) {
	neighbors, err := s.VyOS.ShowRIPNeighbors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the RIP neighbors", err)
		return
	}
	writeJSON(w, http.StatusOK, ripNeighborsResponse{Neighbors: neighbors})
}

func (s *Server) handleRIPngNeighbors(w http.ResponseWriter, r *http.Request) {
	neighbors, err := s.VyOS.ShowRIPngNeighbors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the RIPng neighbors", err)
		return
	}
	writeJSON(w, http.StatusOK, ripNeighborsResponse{Neighbors: neighbors})
}

type babelNeighborsResponse struct {
	Neighbors []vyos.BabelNeighbor `json:"neighbors"`
}

func (s *Server) handleBabelNeighbors(w http.ResponseWriter, r *http.Request) {
	neighbors, err := s.VyOS.ShowBabelNeighbors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the Babel neighbors", err)
		return
	}
	writeJSON(w, http.StatusOK, babelNeighborsResponse{Neighbors: neighbors})
}

type rpkiConnectionsResponse struct {
	Connected []vyos.RPKIConnection `json:"connected"`
}

// handleRPKIConnections returns the RPKI caches that are connected in
// ?vrf=..., or outside of any VRF.
func (s *Server) handleRPKIConnections(w http.ResponseWriter, r *http.Request) {
	vrf, ok := requestedVRF(w, r)
	if !ok {
		return
	}
	connected, err := s.VyOS.ShowRPKIConnections(r.Context(), vrf)
	if err != nil {
		s.handleVyOSError(w, "fetching the RPKI connections", err)
		return
	}
	writeJSON(w, http.StatusOK, rpkiConnectionsResponse{Connected: connected})
}

type isisNeighborsResponse struct {
	Neighbors []vyos.ISISNeighbor `json:"neighbors"`
}

// handleISISNeighbors returns the neighbors in ?vrf=..., or those outside of
// any VRF.
func (s *Server) handleISISNeighbors(w http.ResponseWriter, r *http.Request) {
	vrf, ok := requestedVRF(w, r)
	if !ok {
		return
	}
	neighbors, err := s.VyOS.ShowISISNeighbors(r.Context(), vrf)
	if err != nil {
		s.handleVyOSError(w, "fetching the IS-IS neighbors", err)
		return
	}
	writeJSON(w, http.StatusOK, isisNeighborsResponse{Neighbors: neighbors})
}

func (s *Server) handleOpenFabricNeighbors(w http.ResponseWriter, r *http.Request) {
	neighbors, err := s.VyOS.ShowOpenFabricNeighbors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the OpenFabric neighbors", err)
		return
	}
	writeJSON(w, http.StatusOK, isisNeighborsResponse{Neighbors: neighbors})
}

type ldpNeighborsResponse struct {
	Neighbors []vyos.LDPNeighbor `json:"neighbors"`
}

func (s *Server) handleLDPNeighbors(w http.ResponseWriter, r *http.Request) {
	neighbors, err := s.VyOS.ShowLDPNeighbors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the LDP neighbors", err)
		return
	}
	writeJSON(w, http.StatusOK, ldpNeighborsResponse{Neighbors: neighbors})
}

type ldpLabelsResponse struct {
	Count int `json:"count"`
}

func (s *Server) handleLDPLabels(w http.ResponseWriter, r *http.Request) {
	count, err := s.VyOS.CountLDPLabels(r.Context())
	if err != nil {
		s.handleVyOSError(w, "counting the MPLS labels", err)
		return
	}
	writeJSON(w, http.StatusOK, ldpLabelsResponse{Count: count})
}

type srv6LocatorsResponse struct {
	Locators []vyos.SRv6Locator `json:"locators"`
}

func (s *Server) handleSRv6Locators(w http.ResponseWriter, r *http.Request) {
	locators, err := s.VyOS.ShowSRv6Locators(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the SRv6 locators", err)
		return
	}
	writeJSON(w, http.StatusOK, srv6LocatorsResponse{Locators: locators})
}

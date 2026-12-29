package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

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
	neighbors, err := s.VyOS.ShowOSPFNeighbors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the OSPF neighbors", err)
		return
	}
	writeJSON(w, http.StatusOK, ospfNeighborsResponse{Neighbors: neighbors})
}

func (s *Server) handleOSPFv3Neighbors(w http.ResponseWriter, r *http.Request) {
	neighbors, err := s.VyOS.ShowOSPFv3Neighbors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the OSPFv3 neighbors", err)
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

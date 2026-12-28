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

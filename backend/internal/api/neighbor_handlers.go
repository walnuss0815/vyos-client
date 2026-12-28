package api

import (
	"net/http"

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

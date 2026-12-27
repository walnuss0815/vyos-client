package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type containerStatesResponse struct {
	Containers []vyos.ContainerState `json:"containers"`
}

func (s *Server) handleContainerStates(w http.ResponseWriter, r *http.Request) {
	states, err := s.VyOS.ShowContainerStates(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the state of the containers", err)
		return
	}
	writeJSON(w, http.StatusOK, containerStatesResponse{Containers: states})
}

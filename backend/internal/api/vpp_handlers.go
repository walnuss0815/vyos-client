package api

import "net/http"

func (s *Server) handleVPPStatus(w http.ResponseWriter, r *http.Request) {
	status, err := s.VyOS.ShowVPPStatus(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the state of VPP", err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

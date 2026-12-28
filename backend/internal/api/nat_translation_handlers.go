package api

import "net/http"

func (s *Server) handleNATTranslations(w http.ResponseWriter, r *http.Request) {
	translations, err := s.VyOS.ShowNATTranslations(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the NAT translations", err)
		return
	}
	writeJSON(w, http.StatusOK, translations)
}

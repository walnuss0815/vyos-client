package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type natTranslationsResponse struct {
	Translations []vyos.NATTranslation `json:"translations"`
}

func (s *Server) handleNATTranslations(w http.ResponseWriter, r *http.Request) {
	translations, err := s.VyOS.ShowNATTranslations(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the NAT translations", err)
		return
	}
	writeJSON(w, http.StatusOK, natTranslationsResponse{Translations: translations})
}

package api

import (
	"net/http"
	"net/netip"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

const maxNATTranslations = 200

// natTranslationsRequest comes in the body of a POST request, like the
// addresses for the diagnostics. What is empty doesn't filter.
type natTranslationsRequest struct {
	Kind     vyos.NATKind `json:"kind"`
	Address  string       `json:"address"`
	Port     uint16       `json:"port"`
	Protocol string       `json:"protocol"`
}

func (s *Server) handleNATTranslations(w http.ResponseWriter, r *http.Request) {
	var body natTranslationsRequest
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	filter := vyos.NATFilter{Kind: body.Kind, Port: body.Port, Protocol: body.Protocol}
	switch body.Kind {
	case "", vyos.SourceNAT, vyos.DestinationNAT:
	default:
		writeError(w, http.StatusBadRequest, "unknown kind of NAT")
		return
	}
	if body.Address != "" {
		address, err := netip.ParseAddr(body.Address)
		if err != nil || !address.Is4() {
			writeError(w, http.StatusBadRequest, "Enter an IPv4 address.")
			return
		}
		filter.Address = address
	}
	translations, err := s.VyOS.ShowNATTranslations(r.Context(), filter, maxNATTranslations)
	if err != nil {
		s.handleDiagnosticsError(w, "fetching the NAT translations", err)
		return
	}
	writeJSON(w, http.StatusOK, translations)
}

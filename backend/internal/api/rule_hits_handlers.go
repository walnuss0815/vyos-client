package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type firewallHitsResponse struct {
	Rulesets map[string]vyos.RuleHits `json:"rulesets"`
}

func (s *Server) handleFirewallHits(w http.ResponseWriter, r *http.Request) {
	rulesets, err := s.VyOS.ShowFirewallHits(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the hits of the firewall rules", err)
		return
	}
	writeJSON(w, http.StatusOK, firewallHitsResponse{Rulesets: rulesets})
}

type natHitsResponse struct {
	Rules vyos.RuleHits `json:"rules"`
}

// handleNATHits is for the "source" or "destination" rules.
func (s *Server) handleNATHits(kind string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		rules, err := s.VyOS.ShowNATHits(r.Context(), kind)
		if err != nil {
			s.handleVyOSError(w, "fetching the hits of the NAT rules", err)
			return
		}
		writeJSON(w, http.StatusOK, natHitsResponse{Rules: rules})
	}
}

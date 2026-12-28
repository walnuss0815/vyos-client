package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func (s *Server) handleNTPStatus(w http.ResponseWriter, r *http.Request) {
	status, err := s.VyOS.ShowNTPStatus(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the NTP status", err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

type dynamicDNSStatusResponse struct {
	Results []vyos.DynamicDNSResult `json:"results"`
}

func (s *Server) handleDynamicDNSStatus(w http.ResponseWriter, r *http.Request) {
	results, err := s.VyOS.ShowDynamicDNSStatus(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the dynamic DNS status", err)
		return
	}
	writeJSON(w, http.StatusOK, dynamicDNSStatusResponse{Results: results})
}

func (s *Server) handleDNSForwardingStatus(w http.ResponseWriter, r *http.Request) {
	status, err := s.VyOS.ShowDNSForwardingStatus(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the DNS forwarding status", err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

type lldpNeighborsResponse struct {
	Neighbors []vyos.LLDPNeighbor `json:"neighbors"`
}

func (s *Server) handleLLDPNeighbors(w http.ResponseWriter, r *http.Request) {
	neighbors, err := s.VyOS.ShowLLDPNeighbors(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the LLDP neighbors", err)
		return
	}
	writeJSON(w, http.StatusOK, lldpNeighborsResponse{Neighbors: neighbors})
}

// handleCheckSystemUpdate is a POST, because the router contacts the update
// address each time.
func (s *Server) handleCheckSystemUpdate(w http.ResponseWriter, r *http.Request) {
	update, err := s.VyOS.CheckSystemUpdate(r.Context())
	if err != nil {
		s.handleVyOSError(w, "checking for VyOS updates", err)
		return
	}
	writeJSON(w, http.StatusOK, update)
}

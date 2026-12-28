package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type sshHostKeysResponse struct {
	Keys []vyos.SSHHostKey `json:"keys"`
}

func (s *Server) handleSSHHostKeys(w http.ResponseWriter, r *http.Request) {
	keys, err := s.VyOS.ShowSSHHostKeys(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the SSH host keys", err)
		return
	}
	writeJSON(w, http.StatusOK, sshHostKeysResponse{Keys: keys})
}

type sshBlockedResponse struct {
	Addresses []string `json:"addresses"`
}

func (s *Server) handleSSHBlocked(w http.ResponseWriter, r *http.Request) {
	addresses, err := s.VyOS.ShowSSHBlocked(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the addresses blocked by SSH", err)
		return
	}
	writeJSON(w, http.StatusOK, sshBlockedResponse{Addresses: addresses})
}

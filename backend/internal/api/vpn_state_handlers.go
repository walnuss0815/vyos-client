package api

import (
	"errors"
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type ipsecTunnelsResponse struct {
	Tunnels []vyos.IPsecTunnel `json:"tunnels"`
}

func (s *Server) handleIPsecTunnels(w http.ResponseWriter, r *http.Request) {
	tunnels, err := s.VyOS.ShowIPsecTunnels(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the state of the IPsec tunnels", err)
		return
	}
	writeJSON(w, http.StatusOK, ipsecTunnelsResponse{Tunnels: tunnels})
}

type dmvpnPeersResponse struct {
	Peers []vyos.DMVPNPeer `json:"peers"`
}

func (s *Server) handleDMVPNPeers(w http.ResponseWriter, r *http.Request) {
	peers, err := s.VyOS.ShowDMVPNPeers(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the DMVPN peers", err)
		return
	}
	writeJSON(w, http.StatusOK, dmvpnPeersResponse{Peers: peers})
}

type vpnUsersResponse struct {
	Running bool           `json:"running"`
	Users   []vyos.VPNUser `json:"users"`
}

func (s *Server) handleVPNUsers(w http.ResponseWriter, r *http.Request) {
	server := r.PathValue("server")
	if !vyos.IsVPNServer(server) {
		writeError(w, http.StatusNotFound, "unknown VPN server")
		return
	}
	users, err := s.VyOS.ShowVPNUsers(r.Context(), server)
	if errors.Is(err, vyos.ErrNotRunning) {
		writeJSON(w, http.StatusOK, vpnUsersResponse{Users: []vyos.VPNUser{}})
		return
	}
	if err != nil {
		s.handleVyOSError(w, "fetching the connected VPN users", err)
		return
	}
	writeJSON(w, http.StatusOK, vpnUsersResponse{Running: true, Users: users})
}

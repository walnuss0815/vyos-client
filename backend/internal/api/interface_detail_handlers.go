package api

import (
	"net/http"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

func (s *Server) handleLinkChanges(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if !vyos.IsInterfaceName(name) {
		writeError(w, http.StatusNotFound, "unknown interface")
		return
	}
	changes, err := s.VyOS.ShowLinkChanges(r.Context(), name)
	if err != nil {
		s.handleVyOSError(w, "fetching the link changes", err)
		return
	}
	writeJSON(w, http.StatusOK, changes)
}

func (s *Server) handleEthernetCard(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if !vyos.IsEthernetInterfaceName(name) {
		writeError(w, http.StatusNotFound, "unknown interface")
		return
	}
	card, err := s.VyOS.ShowEthernetCard(r.Context(), name)
	if err != nil {
		s.handleVyOSError(w, "fetching the abilities of the network card", err)
		return
	}
	writeJSON(w, http.StatusOK, card)
}

type dhcpClientLeasesResponse struct {
	Leases []vyos.DHCPClientLease `json:"leases"`
}

func (s *Server) handleDHCPClientLeases(w http.ResponseWriter, r *http.Request) {
	leases, err := s.VyOS.ShowDHCPClientLeases(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the leases of the DHCP client", err)
		return
	}
	writeJSON(w, http.StatusOK, dhcpClientLeasesResponse{Leases: leases})
}

type bridgeMACsResponse struct {
	MACs []vyos.BridgeMAC `json:"macs"`
}

// handleBridgeMACs asks for one bridge after the other: VyOS has no command
// for all of them. Their names come from VyOS, not from the request.
func (s *Server) handleBridgeMACs(w http.ResponseWriter, r *http.Request) {
	interfaces, err := s.VyOS.ShowInterfaces(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching interfaces", err)
		return
	}
	macs := []vyos.BridgeMAC{}
	for _, iface := range interfaces {
		if !vyos.IsBridgeName(iface.Name) {
			continue
		}
		found, err := s.VyOS.ShowBridgeMACs(r.Context(), iface.Name)
		if err != nil {
			s.handleVyOSError(w, "fetching the MAC addresses of the bridges", err)
			return
		}
		for i := range found {
			found[i].Vendor = s.Options.Vendor(found[i].MACAddress)
		}
		macs = append(macs, found...)
	}
	writeJSON(w, http.StatusOK, bridgeMACsResponse{MACs: macs})
}

type wireGuardResponse struct {
	Interfaces []vyos.WireGuardStatus `json:"interfaces"`
}

// handleWireGuard asks for one interface after the other, like
// handleBridgeMACs.
func (s *Server) handleWireGuard(w http.ResponseWriter, r *http.Request) {
	interfaces, err := s.VyOS.ShowInterfaces(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching interfaces", err)
		return
	}
	states := []vyos.WireGuardStatus{}
	for _, iface := range interfaces {
		if !vyos.IsWireGuardName(iface.Name) {
			continue
		}
		state, err := s.VyOS.ShowWireGuard(r.Context(), iface.Name)
		if err != nil {
			s.handleVyOSError(w, "fetching the WireGuard state", err)
			return
		}
		if state != nil {
			states = append(states, *state)
		}
	}
	writeJSON(w, http.StatusOK, wireGuardResponse{Interfaces: states})
}

type openVPNResponse struct {
	Servers []vyos.OpenVPNServer `json:"servers"`
}

func (s *Server) handleOpenVPN(w http.ResponseWriter, r *http.Request) {
	servers, err := s.VyOS.ShowOpenVPNServers(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching the OpenVPN clients", err)
		return
	}
	writeJSON(w, http.StatusOK, openVPNResponse{Servers: servers})
}

type wirelessResponse struct {
	Interfaces []vyos.WirelessNetwork `json:"interfaces"`
}

// handleWireless asks for one interface after the other, like
// handleBridgeMACs.
func (s *Server) handleWireless(w http.ResponseWriter, r *http.Request) {
	interfaces, err := s.VyOS.ShowInterfaces(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching interfaces", err)
		return
	}
	networks := []vyos.WirelessNetwork{}
	for _, iface := range interfaces {
		// Nobody is connected to a network that is off.
		if !vyos.IsWirelessName(iface.Name) || iface.OperState != "up" {
			continue
		}
		devices, err := s.VyOS.ShowWirelessDevices(r.Context(), iface.Name)
		if err != nil {
			s.handleVyOSError(w, "fetching the Wi-Fi devices", err)
			return
		}
		for i := range devices {
			devices[i].Vendor = s.Options.Vendor(devices[i].MAC)
		}
		networks = append(networks, vyos.WirelessNetwork{Name: iface.Name, Devices: devices})
	}
	writeJSON(w, http.StatusOK, wirelessResponse{Interfaces: networks})
}

type modemsResponse struct {
	Modems []vyos.Modem `json:"modems"`
}

func (s *Server) handleModems(w http.ResponseWriter, r *http.Request) {
	interfaces, err := s.VyOS.ShowInterfaces(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching interfaces", err)
		return
	}
	modems := []vyos.Modem{}
	for _, iface := range interfaces {
		if !vyos.IsModemName(iface.Name) {
			continue
		}
		modem, err := s.VyOS.ShowModem(r.Context(), iface.Name)
		if err != nil {
			s.handleVyOSError(w, "fetching the state of the modems", err)
			return
		}
		if modem != nil {
			modems = append(modems, *modem)
		}
	}
	writeJSON(w, http.StatusOK, modemsResponse{Modems: modems})
}

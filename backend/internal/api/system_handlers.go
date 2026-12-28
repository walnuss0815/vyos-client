// Package api: handlers for live operational (not configuration) data
// - interface status, routes, and system info - sourced from VyOS's
// `/show` and `/info` op-mode endpoints rather than `/retrieve`. See
// docs/architecture.md for the config-vs-operational distinction.
package api

import (
	"context"
	"net/http"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

type systemInfoResponse struct {
	Hostname string `json:"hostname"`
	Version  string `json:"version"`
	// LoginBanner is VyOS's own configured `system login banner` text
	// (surfaced by VyOS's /info endpoint under the name "banner" - not
	// to be confused with anything of this app's own). Empty when the
	// router has none configured. Not sensitive - it's text VyOS
	// itself shows to anyone reaching the router's CLI/API pre-auth.
	LoginBanner string `json:"loginBanner"`
	// ConfigWarningsEnabled mirrors Server.ConfigWarningsEnabled (an
	// env-var-controlled deployment setting, not VyOS state) - piggy-
	// backed onto this endpoint rather than a dedicated one since it's
	// already fetched once (useSystemInfo()) and cached everywhere the
	// frontend needs to decide whether to show the config warnings
	// banner, including pre-login (harmless to expose here - it's not
	// sensitive, same as hostname/version below).
	ConfigWarningsEnabled bool `json:"configWarningsEnabled"`
	// SelfUpgradeEnabled mirrors Server.SelfUpgradeEnabled - same
	// piggy-backing reasoning as ConfigWarningsEnabled above, so
	// SystemLayout.tsx can decide whether to render the Upgrades tab
	// as enabled or disabled-with-instructions without an extra
	// round trip. Not sensitive - it's just a deployment-time feature
	// flag, not VyOS state.
	SelfUpgradeEnabled bool `json:"selfUpgradeEnabled"`
	// FileBrowserEnabled mirrors Server.FileBrowserEnabled - same
	// piggy-backing reasoning as SelfUpgradeEnabled above, so
	// Layout.tsx can hint the Files nav item is off before the
	// operator even clicks into it (mirroring SystemLayout.tsx's own
	// "(off)" suffix for the Upgrades tab). The actual gating still
	// happens at handleFileBrowserRoots/handleFiles themselves, not
	// here - this is purely a UI hint.
	FileBrowserEnabled bool `json:"fileBrowserEnabled"`
	// ContainerUpdateChecksEnabled mirrors
	// Server.ContainerUpdateChecksEnabled, so that the page of a container
	// can leave out the check.
	ContainerUpdateChecksEnabled bool `json:"containerUpdateChecksEnabled"`
	// SafeApplyDefaultSeconds mirrors Server.SafeApplyDefaultSeconds,
	// the suggested default commit-confirm countdown for the UI.
	SafeApplyDefaultSeconds int `json:"safeApplyDefaultSeconds"`
}

// handleSystemInfo wraps VyOS's unauthenticated GET /info (hostname,
// version, banner). Unlike every other data endpoint, this one is
// intentionally NOT wrapped in RequireSession (see server.go's route
// table): the login page shows the router's hostname before the user
// has signed in, and since the underlying VyOS call itself requires
// no API key either, gating it here would only hide the same
// information the router's own HTTPS API already exposes to anyone
// who can reach it.
func (s *Server) handleSystemInfo(w http.ResponseWriter, r *http.Request) {
	info, err := s.VyOS.Info(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching system info", err)
		return
	}
	writeJSON(w, http.StatusOK, systemInfoResponse{
		Hostname:              info.Hostname,
		Version:               info.Version,
		LoginBanner:           info.Banner,
		ConfigWarningsEnabled: s.ConfigWarningsEnabled,
		SelfUpgradeEnabled:    s.SelfUpgradeEnabled,
		FileBrowserEnabled:    s.FileBrowserEnabled,

		ContainerUpdateChecksEnabled: s.ContainerUpdateChecksEnabled,
		SafeApplyDefaultSeconds:      s.SafeApplyDefaultSeconds,
	})
}

type interfacesResponse struct {
	Interfaces []vyos.Interface `json:"interfaces"`
}

func (s *Server) handleInterfaces(w http.ResponseWriter, r *http.Request) {
	interfaces, err := s.VyOS.ShowInterfaces(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching interfaces", err)
		return
	}
	writeJSON(w, http.StatusOK, interfacesResponse{Interfaces: interfaces})
}

// interfaceLinkTimeout bounds handleInterfaceLinks' VyOS calls as a
// whole, so a few hung ports can't push the response past the server's
// 60s WriteTimeout. A var only so tests can shorten it (export_test.go).
var interfaceLinkTimeout = 45 * time.Second

type interfaceLinksResponse struct {
	Links map[string]vyos.InterfaceLink `json:"links"`
}

// handleInterfaceLinks returns link speed and duplex for every Ethernet
// port. VyOS only offers these one port at a time, so this costs one
// op-mode round trip per port; the frontend polls it at the shared
// refresh interval, never the live-chart cadence. Port names come from
// VyOS itself, never from the request. A port whose lookup fails is
// skipped rather than failing the rest, and once interfaceLinkTimeout
// runs out the ports collected so far are returned, with a warning
// naming the port the lookups stopped at.
func (s *Server) handleInterfaceLinks(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), interfaceLinkTimeout)
	defer cancel()
	interfaces, err := s.VyOS.ShowInterfaces(ctx)
	if err != nil {
		s.handleVyOSError(w, "fetching interfaces", err)
		return
	}
	links := map[string]vyos.InterfaceLink{}
	for _, iface := range interfaces {
		if !vyos.IsEthernetInterfaceName(iface.Name) {
			continue
		}
		link, err := s.VyOS.ShowEthernetLink(ctx, iface.Name)
		if err != nil {
			if ctx.Err() != nil {
				// Not logged when the browser just went away.
				if r.Context().Err() == nil {
					s.Logger.Warn("interface link lookups ran out of time", "interface", iface.Name, "timeout", interfaceLinkTimeout)
				}
				break
			}
			s.Logger.Warn("fetching interface link", "interface", iface.Name, "error", err)
			continue
		}
		if link != (vyos.InterfaceLink{}) {
			links[iface.Name] = link
		}
	}
	writeJSON(w, http.StatusOK, interfaceLinksResponse{Links: links})
}

type routesResponse struct {
	IPv4 []vyos.Route `json:"ipv4"`
	IPv6 []vyos.Route `json:"ipv6"`
}

// handleRoutes returns the routes of ?vrf=..., or those outside of any VRF.
func (s *Server) handleRoutes(w http.ResponseWriter, r *http.Request) {
	vrf := r.URL.Query().Get("vrf")
	if vrf != "" && !vyos.IsVRFName(vrf) {
		writeError(w, http.StatusBadRequest, "invalid VRF name")
		return
	}
	ipv4, err := s.VyOS.ShowRoutes(r.Context(), vyos.RouteFamilyIPv4, vrf)
	if err != nil {
		s.handleVyOSError(w, "fetching IPv4 routes", err)
		return
	}
	ipv6, err := s.VyOS.ShowRoutes(r.Context(), vyos.RouteFamilyIPv6, vrf)
	if err != nil {
		s.handleVyOSError(w, "fetching IPv6 routes", err)
		return
	}
	writeJSON(w, http.StatusOK, routesResponse{IPv4: ipv4, IPv6: ipv6})
}

type systemResourcesResponse struct {
	Uptime  *vyos.SystemUptime  `json:"uptime"`
	CPU     *vyos.SystemCPU     `json:"cpu"`
	Memory  *vyos.SystemMemory  `json:"memory"`
	Storage *vyos.SystemStorage `json:"storage,omitempty"`
}

// handleSystemResources returns live uptime/CPU/memory/disk-usage
// data (`show system uptime|cpu|memory|storage`). Storage is the one
// field that can legitimately be absent (omitted, not null-valued -
// see vyos.ShowStorage's doc comment for when VyOS itself reports it
// unavailable) without failing the whole request; uptime/CPU/memory
// failing is treated as a hard error, since they should always
// succeed together if the backend can reach VyOS at all - the same
// all-or-nothing handling handleRoutes uses for its two ShowRoutes
// calls.
func (s *Server) handleSystemResources(w http.ResponseWriter, r *http.Request) {
	uptime, err := s.VyOS.ShowUptime(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching system uptime", err)
		return
	}
	cpu, err := s.VyOS.ShowCPU(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching system CPU info", err)
		return
	}
	memory, err := s.VyOS.ShowMemory(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching system memory", err)
		return
	}
	storage, err := s.VyOS.ShowStorage(r.Context())
	if err != nil {
		s.handleVyOSError(w, "fetching system storage", err)
		return
	}
	writeJSON(w, http.StatusOK, systemResourcesResponse{
		Uptime:  uptime,
		CPU:     cpu,
		Memory:  memory,
		Storage: storage,
	})
}

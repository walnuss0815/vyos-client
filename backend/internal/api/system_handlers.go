// Package api: handlers for live operational (not configuration) data
// - interface status, routes, and system info - sourced from VyOS's
// `/show` and `/info` op-mode endpoints rather than `/retrieve`. See
// docs/architecture.md for the config-vs-operational distinction.
package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// systemInfoAge is how old the answer of handleSystemInfo may be. A router needs
// longer to restart, so the first answer after that has the new version. A var
// only so tests can shorten it (export_test.go).
var systemInfoAge = 3 * time.Second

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
	// the UI can leave out the Upgrades page without an extra round
	// trip. Not sensitive - it's just a deployment-time feature
	// flag, not VyOS state.
	SelfUpgradeEnabled bool `json:"selfUpgradeEnabled"`
	// FileBrowserEnabled mirrors Server.FileBrowserEnabled - same
	// piggy-backing reasoning as SelfUpgradeEnabled above, so
	// the UI can leave out the Files page. The actual gating still
	// happens at handleFileBrowserRoots/handleFiles themselves, not
	// here - this is only for the UI.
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
// who can reach it. Anybody can send it, so it doesn't ask VyOS each time.
func (s *Server) handleSystemInfo(w http.ResponseWriter, r *http.Request) {
	info, _, err := s.info.get(r.Context(), systemInfoAge, s.changes.Load(), s.readInfo)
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

func (s *Server) readInfo(ctx context.Context) (*vyos.InfoResponse, error) {
	info, err := s.VyOS.Info(ctx)
	if err == nil && s.Options != nil {
		s.Options.saw(info.Version)
	}
	return info, err
}

type interfacesResponse struct {
	Interfaces []vyos.Interface `json:"interfaces"`
	// MeasuredAt is in milliseconds since 1970. Rates need it, because the
	// reading can be older than the answer.
	MeasuredAt int64 `json:"measuredAt"`
}

func (s *Server) handleInterfaces(w http.ResponseWriter, r *http.Request) {
	interfaces, at, err := s.interfaces.get(r.Context(), maxAge(r), s.changes.Load(), s.VyOS.ShowInterfaces)
	if err != nil {
		s.handleVyOSError(w, "fetching interfaces", err)
		return
	}
	writeJSON(w, http.StatusOK, interfacesResponse{Interfaces: interfaces, MeasuredAt: at.UnixMilli()})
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
// naming the port the lookups stopped at. If a commit holds up the lookups, it
// fails, and the frontend tries again.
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
		if errors.Is(err, vyos.ErrCommitRunning) {
			s.handleVyOSError(w, "fetching interface links", err)
			return
		}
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
// A full BGP table is a lot to read and to hold in memory, so tabs share one
// reading of each VRF, see sharedReading.
func (s *Server) handleRoutes(w http.ResponseWriter, r *http.Request) {
	vrf := r.URL.Query().Get("vrf")
	if vrf != "" && !vyos.IsVRFName(vrf) {
		writeError(w, http.StatusBadRequest, "invalid VRF name")
		return
	}
	value, _ := s.routes.LoadOrStore(vrf, new(sharedReading[routesResponse]))
	reading := value.(*sharedReading[routesResponse])
	routes, _, err := reading.get(r.Context(), maxAge(r), s.changes.Load(), func(ctx context.Context) (res routesResponse, err error) {
		if res.IPv4, err = s.VyOS.ShowRoutes(ctx, vyos.RouteFamilyIPv4, vrf); err != nil {
			return res, err
		}
		res.IPv6, err = s.VyOS.ShowRoutes(ctx, vyos.RouteFamilyIPv6, vrf)
		return res, err
	})
	if err != nil {
		// Not one entry for each name that somebody asks for.
		s.routes.CompareAndDelete(vrf, value)
		s.handleVyOSError(w, "fetching routes", err)
		return
	}
	writeJSON(w, http.StatusOK, routes)
}

type kernelRoutesResponse struct {
	Routes []vyos.KernelRoute `json:"routes"`
}

// handleKernelRoutes returns the IPv4 routes of ?vrf=... that don't come from
// FRR, such as failover routes.
func (s *Server) handleKernelRoutes(w http.ResponseWriter, r *http.Request) {
	vrf := r.URL.Query().Get("vrf")
	if vrf != "" && !vyos.IsVRFName(vrf) {
		writeError(w, http.StatusBadRequest, "invalid VRF name")
		return
	}
	routes, err := s.VyOS.ShowKernelRoutes(r.Context(), vrf)
	if err != nil {
		s.handleVyOSError(w, "fetching kernel routes", err)
		return
	}
	writeJSON(w, http.StatusOK, kernelRoutesResponse{Routes: routes})
}

type systemResources struct {
	Uptime  *vyos.SystemUptime  `json:"uptime"`
	CPU     *vyos.SystemCPU     `json:"cpu"`
	Memory  *vyos.SystemMemory  `json:"memory"`
	Storage *vyos.SystemStorage `json:"storage,omitempty"`
}

type systemResourcesResponse struct {
	systemResources
	// MeasuredAt is like that of interfacesResponse.
	MeasuredAt int64 `json:"measuredAt"`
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
	resources, at, err := s.resources.get(r.Context(), maxAge(r), s.changes.Load(), s.readResources)
	if err != nil {
		s.handleVyOSError(w, "fetching system resources", err)
		return
	}
	writeJSON(w, http.StatusOK, systemResourcesResponse{systemResources: resources, MeasuredAt: at.UnixMilli()})
}

func (s *Server) readResources(ctx context.Context) (res systemResources, err error) {
	if res.Uptime, err = s.VyOS.ShowUptime(ctx); err != nil {
		return res, fmt.Errorf("uptime: %w", err)
	}
	if res.CPU, err = s.VyOS.ShowCPU(ctx); err != nil {
		return res, fmt.Errorf("CPU: %w", err)
	}
	if res.Memory, err = s.VyOS.ShowMemory(ctx); err != nil {
		return res, fmt.Errorf("memory: %w", err)
	}
	if res.Storage, err = s.VyOS.ShowStorage(ctx); err != nil {
		return res, fmt.Errorf("storage: %w", err)
	}
	return res, nil
}

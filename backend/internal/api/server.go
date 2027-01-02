// Package api implements the backend-for-frontend HTTP API: it serves
// the SPA's requests, holds the VyOS API key, and translates browser
// requests into calls against the VyOS REST client. It holds no
// durable state of its own.
package api

import (
	"context"
	"log/slog"
	"net/http"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"github.com/walnuss0815/vyos-client/backend/internal/auth"
	"github.com/walnuss0815/vyos-client/backend/internal/imageupdate"
	"github.com/walnuss0815/vyos-client/backend/internal/selfupgrade"
	"github.com/walnuss0815/vyos-client/backend/internal/servercert"
	"github.com/walnuss0815/vyos-client/backend/internal/vyos"
)

// Server wires together the VyOS client, the auth/session engine, and
// the HTTP handlers.
type Server struct {
	VyOS     *vyos.Client
	Sessions *auth.SessionManager
	Verifier auth.CredentialVerifier
	Limiter  *auth.LoginLimiter
	Logger   *slog.Logger

	// refusalsLogged holds the actions whose refusal by VyOS is in the log.
	refusalsLogged sync.Map

	// Version is this binary's own release version (see
	// cmd/vyos-client's `version` var), surfaced via /healthz - not
	// VyOS state. "dev" for local/non-release builds, same as that
	// var's own default.
	Version string

	// CookiesSecure controls the Secure flag on issued cookies. Should
	// be true in production (the backend always serves HTTPS); a
	// build/dev flag can disable it for local HTTP development only.
	CookiesSecure bool

	// SafeApplyDefaultSeconds is surfaced to the frontend as the
	// suggested default commit-confirm countdown.
	SafeApplyDefaultSeconds int

	// ConfigWarningsEnabled is surfaced to the frontend (via
	// handleSystemInfo) so it knows whether to show the config
	// warnings banner at all - see config.Config.ConfigWarningsEnabled
	// for the full rationale on why this is opt-in.
	ConfigWarningsEnabled bool

	// StaticLogin is true if the app has its own login instead of those of
	// VyOS's users.
	StaticLogin bool
	// SelfUpgradeEnabled mirrors config.Config.SelfUpgradeEnabled -
	// surfaced to the frontend (via handleSystemInfo) so it knows
	// whether there is a System > Upgrades page.
	SelfUpgradeEnabled bool
	// SelfUpgradeContainerName mirrors
	// config.Config.SelfUpgradeContainerName. Only meaningful (and
	// only read) when SelfUpgradeEnabled is true.
	SelfUpgradeContainerName string
	// SelfUpgradeGitHub is the GitHub releases client used by
	// handleSelfUpgradeStatus - nil when SelfUpgradeEnabled is false,
	// in which case that handler never calls it (see its own doc
	// comment). Constructed once at startup (cmd/vyos-client/serve.go)
	// rather than per-request, so its internal cache (see
	// selfupgrade.Client.ListReleases) is actually shared across
	// requests.
	SelfUpgradeGitHub *selfupgrade.Client
	// Certificate is the one of the app's own listener, nil without TLS.
	Certificate *servercert.Source
	// SelfUpgradeGHCRHost overrides the registry host
	// selfUpgradeImageExists checks for a release's image (normally
	// always the real "ghcr.io") - empty (the always-true production
	// value) means "ghcr.io". Exists purely for tests, which point
	// this at an httptest server's own address instead - mirroring
	// how internal/selfupgrade.Config.BaseURL overrides GitHub's own
	// API base URL for the exact same reason.
	SelfUpgradeGHCRHost string

	// CommitLimiter throttles the handful of routes that trigger a
	// real, comparatively expensive VyOS commit (see Routes' own
	// commitRateLimited wiring) - nil disables rate limiting on those
	// routes entirely (mainly for tests that don't care about it and
	// would otherwise need to construct one just to avoid a nil
	// dereference).
	CommitLimiter *auth.RequestLimiter

	// ContainerUpdateChecksEnabled mirrors
	// config.Config.ContainerUpdateChecksEnabled - surfaced here (not
	// via handleSystemInfo) since, like self-upgrade, the one endpoint
	// that needs it (handleCheckContainerImageUpdate) already reports
	// its own disabled state directly in its response.
	ContainerUpdateChecksEnabled bool
	// ImageRegistry lists tags from whatever registry a container's
	// image reference resolves to - see
	// handleCheckContainerImageUpdate. Constructed unconditionally in
	// cmd/vyos-client/serve.go (unlike SelfUpgradeGitHub, it takes no
	// per-deployment configuration to build), but never actually
	// contacts a registry unless ContainerUpdateChecksEnabled is true.
	ImageRegistry *imageupdate.Client

	// FileBrowserEnabled mirrors config.Config.FileBrowserEnabled -
	// surfaced both here (handleFileBrowserRoots/handleFiles check it
	// directly, each returning their own {"enabled": false} shape when
	// off) and via handleSystemInfo (so the UI can leave out the page).
	FileBrowserEnabled bool

	// Options has the configuration options of the router. Without it, none are
	// known.
	Options *RouterOptions

	imageInstallMu sync.Mutex
	imageInstall   *imageInstall
	// safeApplies are the changes with Safe apply that weren't confirmed.
	// imageInstallMu guards them too.
	safeApplies []*safeApply

	// The live data that every open tab polls, see sharedReading.
	interfaces sharedReading[[]vyos.Interface]
	resources  sharedReading[systemResources]
	// onceResults has the answers to the last changes, see once.
	onceResults onceResults
	// routes has one for each VRF, by name.
	routes sync.Map
	info   sharedReading[*vyos.InfoResponse]
	// changes counts the requests of signed-in users that can have changed
	// something.
	changes atomic.Uint64
}

// Routes returns the fully-wired HTTP handler for the backend, with all
// middleware applied.
func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()
	start := newAppStart()

	// Unauthenticated.
	mux.HandleFunc("POST /api/auth/login", s.handleLogin)
	mux.HandleFunc("GET /healthz", s.handleHealthz)
	// The router's hostname/version, shown on the login page before
	// the user has a session - see handleSystemInfo's doc comment for
	// why this is safe to leave unauthenticated.
	mux.HandleFunc("GET /api/system/info", s.handleSystemInfo)

	// Authenticated (session cookie required); state-changing methods
	// additionally require a matching CSRF token.
	authed := func(h http.HandlerFunc) http.Handler {
		return auth.RequireSession(s.Sessions, s.CookiesSecure)(auth.RequirePageUser(noteUser(auth.RequireCSRF(s.countChanges(h)))))
	}
	// Same as authed, plus a per-user rate limit (s.CommitLimiter) -
	// used only for the routes that trigger a real VyOS commit
	// (commit, import, rollback, restore, and the files for
	// VPN clients, after which VyOS commits), which is a comparatively
	// expensive operation VyOS itself has no rate limit of its own on.
	// Deliberately NOT applied to every authenticated route - e.g.
	// handleSave and handleFiles are already bounded by request/
	// response size caps (see decodeJSON/maxFileViewContentBytes)
	// rather than being "expensive per call" the way a commit is. Nor to
	// the confirmation of a commit: without it, VyOS undoes the change.
	rateLimited := func(h http.HandlerFunc) http.Handler {
		return authed(s.commitRateLimited(withChangeTimeout(h)))
	}
	// For what must not run twice if the browser sends the request again, not even
	// after a restart of the app.
	once := func(h http.HandlerFunc) http.Handler {
		return authed(start.refuseOlder(s.once(h)))
	}
	// The repeat doesn't count for the limit.
	onceLimited := func(h http.HandlerFunc) http.Handler {
		return once(s.commitRateLimited(withChangeTimeout(h)))
	}

	mux.Handle("POST /api/auth/logout", authed(s.handleLogout))
	mux.Handle("GET /api/auth/session", authed(s.handleSessionInfo))

	mux.Handle("GET /api/config/tree", authed(s.handleGetConfigTree))
	mux.Handle("GET /api/config/set-commands", authed(s.handleGetSetCommands))
	mux.Handle("GET /api/config/options", authed(s.handleConfigOptions))
	mux.Handle("POST /api/config/reveal", authed(s.handleReveal))
	mux.Handle("POST /api/config/commit", onceLimited(s.handleCommit))
	mux.Handle("POST /api/config/commit/confirm", once(withChangeTimeout(s.handleCommitConfirm)))
	mux.Handle("POST /api/config/save", once(s.handleSave))
	mux.Handle("POST /api/config/rollback", onceLimited(s.handleRollback))
	mux.Handle("POST /api/config/import", onceLimited(s.handleImportConfig))
	mux.Handle("POST /api/config/backup", authed(s.handleBackup))
	mux.Handle("GET /api/config/revisions", authed(s.handleRevisions))
	mux.Handle("GET /api/config/revisions/{number}/diff", authed(s.handleRevisionDiff))
	mux.Handle("POST /api/config/revisions/{number}/restore", onceLimited(s.handleRestoreRevision))

	mux.Handle("GET /api/system/resources", authed(s.handleSystemResources))
	mux.Handle("GET /api/system/hardware", authed(s.handleHardware))
	mux.Handle("GET /api/system/sensors", authed(s.handleSensors))
	mux.Handle("GET /api/system/disks", authed(s.handleDisks))
	mux.Handle("GET /api/system/connections", authed(s.handleConnections))
	mux.Handle("POST /api/system/reboot", once(s.handleReboot))
	mux.Handle("POST /api/system/poweroff", once(s.handlePoweroff))

	mux.Handle("GET /api/system/images", authed(s.handleSystemImages))
	mux.Handle("POST /api/system/images", once(s.handleAddSystemImage))
	mux.Handle("DELETE /api/system/images", authed(s.handleDeleteSystemImage))
	mux.Handle("PUT /api/system/images/default", authed(s.handleSetDefaultSystemImage))
	mux.Handle("GET /api/system/images/changes", authed(s.handleSystemImageChanges))
	mux.Handle("GET /api/system/images/migration", authed(s.handleSystemImageMigration))
	mux.Handle("POST /api/system/images/check-update", authed(s.handleCheckSystemUpdate))
	mux.Handle("GET /api/system/self-upgrade", authed(s.handleSelfUpgradeStatus))
	mux.Handle("GET /api/interfaces", authed(s.handleInterfaces))
	mux.Handle("GET /api/interfaces/link", authed(s.handleInterfaceLinks))
	mux.Handle("GET /api/interfaces/{name}/link-changes", authed(s.handleLinkChanges))
	mux.Handle("GET /api/interfaces/{name}/card", authed(s.handleEthernetCard))
	mux.Handle("GET /api/interfaces/wireguard", authed(s.handleWireGuard))
	mux.Handle("GET /api/interfaces/wireless", authed(s.handleWireless))
	mux.Handle("GET /api/interfaces/wwan", authed(s.handleModems))
	mux.Handle("GET /api/interfaces/openvpn", authed(s.handleOpenVPN))
	mux.Handle("GET /api/interfaces/openvpn/{name}/client-certificates", authed(s.handleOpenVPNClients))
	mux.Handle("POST /api/interfaces/openvpn/{name}/client-file", rateLimited(s.handleOpenVPNClientFile))
	mux.Handle("GET /api/bridges/macs", authed(s.handleBridgeMACs))
	mux.Handle("GET /api/routes", authed(s.handleRoutes))
	mux.Handle("GET /api/routes/kernel", authed(s.handleKernelRoutes))
	mux.Handle("GET /api/protocols/bgp/neighbors", authed(s.handleBGPNeighbors))
	mux.Handle("GET /api/protocols/ospf/neighbors", authed(s.handleOSPFNeighbors))
	mux.Handle("GET /api/protocols/ospfv3/neighbors", authed(s.handleOSPFv3Neighbors))
	mux.Handle("GET /api/protocols/bfd/sessions", authed(s.handleBFDSessions))
	mux.Handle("GET /api/protocols/igmp-proxy/status", authed(s.handleIGMPProxyStatus))
	mux.Handle("GET /api/protocols/pim/status", authed(s.handlePIMStatus(false)))
	mux.Handle("GET /api/protocols/pim6/status", authed(s.handlePIMStatus(true)))
	mux.Handle("GET /api/protocols/rip/neighbors", authed(s.handleRIPNeighbors))
	mux.Handle("GET /api/protocols/ripng/neighbors", authed(s.handleRIPngNeighbors))
	mux.Handle("GET /api/protocols/babel/neighbors", authed(s.handleBabelNeighbors))
	mux.Handle("GET /api/protocols/isis/neighbors", authed(s.handleISISNeighbors))
	mux.Handle("GET /api/protocols/openfabric/neighbors", authed(s.handleOpenFabricNeighbors))
	mux.Handle("GET /api/protocols/rpki/connections", authed(s.handleRPKIConnections))
	mux.Handle("GET /api/protocols/ldp/neighbors", authed(s.handleLDPNeighbors))
	mux.Handle("GET /api/protocols/ldp/labels", authed(s.handleLDPLabels))
	mux.Handle("GET /api/protocols/srv6/locators", authed(s.handleSRv6Locators))
	mux.Handle("GET /api/access-addresses", authed(s.handleAccessAddresses))
	mux.Handle("GET /api/dhcp/leases", authed(s.handleDHCPLeases))
	mux.Handle("GET /api/dhcp/client-leases", authed(s.handleDHCPClientLeases))
	mux.Handle("GET /api/dhcpv6/leases", authed(s.handleDHCPv6Leases))
	mux.Handle("GET /api/neighbors/{family}", authed(s.handleNeighbors))
	mux.Handle("GET /api/service/ntp/status", authed(s.handleNTPStatus))
	mux.Handle("GET /api/service/dns/dynamic/status", authed(s.handleDynamicDNSStatus))
	mux.Handle("GET /api/service/dns/forwarding/status", authed(s.handleDNSForwardingStatus))
	mux.Handle("GET /api/service/lldp/neighbors", authed(s.handleLLDPNeighbors))
	mux.Handle("GET /api/service/ssh/host-keys", authed(s.handleSSHHostKeys))
	mux.Handle("GET /api/service/ssh/blocked", authed(s.handleSSHBlocked))
	mux.Handle("GET /api/logs", authed(s.handleLogs))

	mux.Handle("POST /api/diagnostics/ping", authed(s.handlePing))
	mux.Handle("POST /api/diagnostics/traceroute", authed(s.handleTraceroute))
	mux.Handle("POST /api/diagnostics/connections", authed(s.handleAddressConnections))
	mux.Handle("GET /api/diagnostics/processes", authed(s.handleProcesses))

	mux.Handle("GET /api/firewall/hits", authed(s.handleFirewallHits))
	mux.Handle("GET /api/firewall/dynamic-groups/members", authed(s.handleDynamicGroupMembers))
	mux.Handle("GET /api/service/suricata/rules", authed(s.handleSuricataRules))
	mux.Handle("GET /api/service/webproxy/lists", authed(s.handleWebproxyLists))
	mux.Handle("GET /api/firewall/geoip-database", authed(s.handleGeoIPDatabase))
	mux.Handle("GET /api/nat/source/hits", authed(s.handleNATHits("nat", "source")))
	mux.Handle("GET /api/nat/destination/hits", authed(s.handleNATHits("nat", "destination")))
	mux.Handle("GET /api/nat66/source/hits", authed(s.handleNATHits("nat66", "source")))
	mux.Handle("GET /api/nat66/destination/hits", authed(s.handleNATHits("nat66", "destination")))
	mux.Handle("POST /api/nat/translations", authed(s.handleNATTranslations))

	mux.Handle("GET /api/container/states", authed(s.handleContainerStates))
	mux.Handle("GET /api/container/images", authed(s.handleContainerImages))
	mux.Handle("POST /api/container/images", authed(s.handlePullContainerImage))
	mux.Handle("DELETE /api/container/images", authed(s.handleDeleteContainerImage))
	mux.Handle("POST /api/container/images/check-update", authed(s.handleCheckContainerImageUpdate))

	mux.Handle("GET /api/files/roots", authed(s.handleFileBrowserRoots))
	mux.Handle("GET /api/files", authed(s.handleFiles))

	mux.Handle("GET /api/load-balancing/wan/status", authed(s.handleWANLoadBalanceStatus))
	mux.Handle("GET /api/load-balancing/haproxy/status", authed(s.handleHAProxyStatus))

	mux.Handle("GET /api/high-availability/vrrp/status", authed(s.handleVRRPStatus))
	mux.Handle("GET /api/high-availability/conntrack-sync/status", authed(s.handleConntrackSyncStatus))

	mux.Handle("GET /api/qos/shaper-status", authed(s.handleQosShaperStatus))
	mux.Handle("GET /api/qos/cake-status", authed(s.handleQosCakeStatus))

	mux.Handle("GET /api/pki/expiry", authed(s.handlePKIExpiry))
	mux.Handle("POST /api/pki/generate", authed(s.handlePKIGenerate))
	mux.Handle("POST /api/pki/crl", authed(s.handlePKICRL))
	mux.Handle("POST /api/pki/export", authed(s.handlePKIExport))

	mux.Handle("GET /api/vpp/status", authed(s.handleVPPStatus))

	mux.Handle("GET /api/vpn/ipsec/tunnels", authed(s.handleIPsecTunnels))
	mux.Handle("GET /api/vpn/ipsec/profile/{connection}", authed(s.handleIPsecProfileInfo))
	mux.Handle("POST /api/vpn/ipsec/profile", rateLimited(s.handleIPsecProfile))
	mux.Handle("GET /api/vpn/dmvpn/peers", authed(s.handleDMVPNPeers))
	mux.Handle("GET /api/vpn/users/{server}", authed(s.handleVPNUsers))

	return requestLogger(s.Logger)(start.announce(withReadTimeout(mux)))
}

// commitRateLimited wraps h with s.CommitLimiter, keyed by the
// authenticated username - available because this only ever runs
// behind auth.RequireSession (see Routes' rateLimited wiring, which
// always composes this inside that). A nil CommitLimiter disables
// rate limiting entirely rather than panicking, so tests/callers that
// construct a Server without one aren't forced to.
func (s *Server) commitRateLimited(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.CommitLimiter != nil {
			user, _ := auth.UserFromContext(r.Context())
			if !s.CommitLimiter.Allow(user) {
				writeError(w, http.StatusTooManyRequests,
					"too many configuration changes in a short time; wait a moment and try again")
				return
			}
		}
		h(w, r)
	}
}

// changeTimeout bounds all that a handler asks VyOS for around a change, so that
// the answer comes before the server's 60s WriteTimeout. Without an answer, the
// browser can't offer to keep a change with Safe apply. A var only so tests can
// shorten it (export_test.go).
var changeTimeout = vyos.ConfigTimeout

func withChangeTimeout(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), changeTimeout)
		defer cancel()
		h(w, r.WithContext(ctx))
	}
}

// readingPosts are the requests that aren't GET, but sign in or only read, and
// ask VyOS several times for that. The others have limits of their own, such as
// installs, pulls, ping and traceroute, or ask only once.
var readingPosts = []string{
	"/api/auth/login",
	"/api/config/backup",
	"/api/config/reveal",
	"/api/diagnostics/connections",
	"/api/nat/translations",
	"/api/pki/export",
}

// withReadTimeout gives a read one limit for everything that it asks VyOS for,
// as changeTimeout does for a change. Otherwise several requests in a row, each
// with up to 30 s, end in a connection that the server closes after 60 s.
func withReadTimeout(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet || slices.Contains(readingPosts, r.URL.Path) {
			ctx, cancel := context.WithTimeout(r.Context(), changeTimeout)
			defer cancel()
			r = r.WithContext(ctx)
		}
		next.ServeHTTP(w, r)
	})
}

type loggedUserKey struct{}

// noteUser tells requestLogger who is signed in.
func noteUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if user, ok := r.Context().Value(loggedUserKey{}).(*string); ok {
			*user, _ = auth.UserFromContext(r.Context())
		}
		next.ServeHTTP(w, r)
	})
}

// requestLogger logs each request, and who it is from unless it only reads.
func requestLogger(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
			var user string
			next.ServeHTTP(rec, r.WithContext(context.WithValue(r.Context(), loggedUserKey{}, &user)))
			attrs := []any{
				"method", r.Method,
				"path", r.URL.Path,
				"status", rec.status,
				"duration_ms", time.Since(start).Milliseconds(),
			}
			if r.Method != http.MethodGet {
				attrs = append(attrs, "address", clientAddress(r), "user", user)
			}
			logger.Info("request", attrs...)
		})
	}
}

// statusRecorder wraps http.ResponseWriter to capture the status code
// for request logging. It deliberately does not forward http.Flusher
// or http.Hijacker: nothing on this server currently streams (SSE) or
// hijacks (WebSocket) a connection, but if a future handler needs
// either, wrapping it here would silently lose that capability - a
// type assertion for http.Flusher/http.Hijacker on this wrapper simply
// fails rather than erroring loudly. Add explicit pass-through methods
// if that's ever needed.
type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(code int) {
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}

// Unwrap lets http.NewResponseController reach the underlying writer,
// so handlers can extend their write deadline through this wrapper.
func (r *statusRecorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }

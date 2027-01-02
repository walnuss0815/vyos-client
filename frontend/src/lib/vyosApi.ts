import { apiRequest } from './api'
import type { AddressConnection } from './diagnosticsApi'
import type { OptionTree } from './routerOptions'
import type { AccelPppKind } from './vpnAccelPppForm'

export interface LoginResponse {
  user: string
  /** The app has its own login, so this is none of VyOS's users. */
  staticLogin?: boolean
}

/** Fails with `otpRequired` if the user needs a one-time code. */
export function login(username: string, password: string, otpCode?: string): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/api/auth/login', { body: { username, password, otpCode } })
}

export function logout(): Promise<void> {
  return apiRequest<void>('/api/auth/logout', { method: 'POST' })
}

export function getSession(): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/api/auth/session')
}

export interface ConfigTreeResponse {
  data: unknown
}

/** Fetches the (masked) configuration subtree rooted at path. An empty
 * path fetches the entire configuration. */
export function getConfigTree(path: string[] = [], signal?: AbortSignal): Promise<ConfigTreeResponse> {
  return apiRequest<ConfigTreeResponse>('/api/config/tree', {
    signal,
    query: { path: path.length ? path.join(',') : undefined },
  })
}

/** Which files for VPN clients VyOS can create on this router. */
export interface GenerateCommands {
  openvpnClient: boolean
  /** Also for servers with a tls-crypt or tls-auth key. */
  openvpnClientTlsKey: boolean
  ipsecProfileIos: boolean
  ipsecProfileWindows: boolean
}

export interface RouterOptionsResponse {
  /** Of VyOS, or empty if the backend doesn't know it yet. */
  version: string
  /** Null if VyOS has no list that the backend can read. */
  options: OptionTree | null
  /** Missing as long as the backend doesn't know it. */
  generate?: GenerateCommands
  /** True only if the router's script for the automatic update check is read and
   * doesn't run text of the update file as a command. */
  updateCheckSafe?: boolean
}

/** All configuration options that this version of VyOS has. */
export function getRouterOptions(signal?: AbortSignal): Promise<RouterOptionsResponse> {
  return apiRequest<RouterOptionsResponse>('/api/config/options', { signal })
}

export interface SetCommandsResponse {
  text: string
}

export function getSetCommands(): Promise<SetCommandsResponse> {
  return apiRequest<SetCommandsResponse>('/api/config/set-commands')
}

export interface RevealResponse {
  value: string
}

/** Fetches the real, unmasked value of a single sensitive config leaf
 * on demand - see backend/internal/api/config_handlers.go's
 * handleReveal for the full rationale (POST body rather than a query
 * param, scoped to sensitive leaves only, audit-logged server-side,
 * single-value leaves only). Deliberately not cached via TanStack
 * Query - callers should keep the revealed value in local component
 * state that's cleared on toggle-off/unmount, not in a shared cache a
 * different component could read back. Fails with 403 if it isn't the
 * password of the login. */
export function revealValue(path: string[], password: string): Promise<RevealResponse> {
  return apiRequest<RevealResponse>('/api/config/reveal', { body: { path, password } })
}

export interface SystemInfo {
  hostname: string
  version: string
  /** VyOS's own configured `system login banner` text, empty when the
   * router has none. Shown at the top of the Dashboard - see
   * DashboardPage.tsx. Not sensitive: it's text VyOS itself shows to
   * anyone reaching the router's CLI/API pre-auth. */
  loginBanner: string
  /** Mirrors the backend's CONFIG_WARNINGS_ENABLED env var (see
   * docs/configuration-reference.md) - an opt-in, disabled-by-default
   * deployment setting, not VyOS state. ConfigWarningsBanner.tsx reads
   * this to decide whether to run its checks at all. */
  configWarningsEnabled: boolean
  /** Mirrors the backend's SELF_UPGRADE_ENABLED env var (see
   * docs/configuration-reference.md) - an opt-in, disabled-by-default
   * deployment setting, not VyOS state. Without it, the Upgrades page
   * doesn't exist, see switchedPages.ts. */
  selfUpgradeEnabled: boolean
  /** Mirrors the backend's FILE_BROWSER_ENABLED env var. Without it, the
   * Files page doesn't exist, see switchedPages.ts. */
  fileBrowserEnabled: boolean
  /** Mirrors the backend's CONTAINER_UPDATE_CHECKS_ENABLED env var. */
  containerUpdateChecksEnabled: boolean
  /** The backend's default for the "Safe apply" seconds input. */
  safeApplyDefaultSeconds?: number
}

/** Live system identity (hostname + VyOS version), sourced from VyOS's
 * own GET /info rather than the configured `system host-name` - one
 * request for both, and reflects live system state rather than just
 * configured intent. */
export function getSystemInfo(): Promise<SystemInfo> {
  return apiRequest<SystemInfo>('/api/system/info')
}

/** `reboot now` - see PowerPage.tsx for the frontend confirmation flow
 * and backend/internal/api/power_handlers.go's handleReboot for why
 * the confirmation itself is a frontend-only concern. */
export function rebootSystem(): Promise<void> {
  return apiRequest<void>('/api/system/reboot', { method: 'POST' })
}

/** `poweroff now`. See rebootSystem's doc comment. */
export function poweroffSystem(): Promise<void> {
  return apiRequest<void>('/api/system/poweroff', { method: 'POST' })
}

/** One GitHub release newer than the currently-running version - see
 * UpgradesPage.tsx under System. `body` is GitHub-flavored Markdown,
 * rendered as-is (react-markdown) rather than reshaped. */
export interface SelfUpgradeRelease {
  version: string
  name: string
  body: string
  /** ISO 8601, or '' if GitHub didn't report one. */
  publishedAt: string
  htmlUrl: string
  /** Whether ghcr.io/<repo>:<version> was verified to actually exist,
   * checked server-side (a manifest existence check against the same
   * registry client the Containers page's own "Check for update"
   * uses). False whenever this couldn't be verified at all, not only
   * when the registry gave a definite "not found" - .github/workflows
   * /release.yml publishes the GitHub Release and the GHCR image as
   * two separate jobs with only a one-directional dependency, so a
   * release can legitimately exist before (or without ever) having a
   * matching image - see docs/architecture.md's "Self-upgrade"
   * section. UpgradesPage.tsx disables "Upgrade" when this is false,
   * rather than only discovering a missing image when the pull
   * itself fails. Only the newest release is checked: every older one
   * is always false, meaning "not checked", not "missing". */
  imageExists: boolean
}

/** GET /api/system/self-upgrade's response. When `enabled` is false
 * (the SELF_UPGRADE_ENABLED default), every other field is left at
 * its zero value and the backend never called GitHub at all - see
 * UpgradesPage.tsx's disabled-state rendering. */
export interface SelfUpgradeStatus {
  enabled: boolean
  containerName: string
  /** "ghcr.io/<owner>/<repo>" - append ":<version>" to build the full
   * image reference to pull. */
  imageRepo: string
  currentVersion: string
  /** The PKI entry that an upgrade should create, so that the new version has
   * the same certificate. The backend fills in the certificate and key when
   * `set pki certificate <name>` is committed. Missing if the
   * certificate stays the same anyway. */
  certificateToKeep?: string
  /** '' if no published releases were found at all. */
  latestVersion: string
  /** False when currentVersion isn't a recognizable version (e.g.
   * "dev", a local/non-release build) - no comparison against
   * available releases was possible at all. Distinguishes "checked,
   * you're up to date" from "can't check updates for this build",
   * which otherwise look identical (updateAvailable=false, empty
   * releases). */
  currentVersionRecognized: boolean
  /** Only ever true when currentVersionRecognized is also true. */
  updateAvailable: boolean
  /** Every release newer than currentVersion, newest first. */
  releases: SelfUpgradeRelease[]
}

/** Checks this app's own GitHub releases for an available update -
 * see docs/architecture.md's "Self-upgrade" section. Cached
 * server-side for a while (internal/selfupgrade.Client), so calling
 * this repeatedly (e.g. on every page load) doesn't hammer GitHub's
 * API.
 *
 * Pass `force: true` (UpgradesPage.tsx's "Refresh" button) to bypass
 * that server-side cache entirely and always perform a live GitHub
 * check - see backend/internal/api/self_upgrade_handlers.go's
 * handleSelfUpgradeStatus doc comment for why a plain call still
 * respects the cache (so ordinary page views never themselves
 * contribute to hammering GitHub's rate-limited API) while an
 * explicit, human-initiated Refresh click always can. */
export function getSelfUpgradeStatus(force?: boolean): Promise<SelfUpgradeStatus> {
  return apiRequest<SelfUpgradeStatus>('/api/system/self-upgrade', {
    query: { force: force ? 'true' : undefined },
  })
}

/** One entry from `show system image` - a VyOS release installed on
 * this router, entirely distinct from container images
 * (ContainerImage above). `isDefaultBoot` is which image starts next
 * time the router reboots (switching it with setDefaultSystemImage,
 * plus a reboot, is how VyOS rolls back to a previously-installed version - see
 * ImagesPage.tsx under System). */
export interface SystemImage {
  name: string
  isDefaultBoot: boolean
  isRunning: boolean
}

export interface InstalledImage {
  /** Whatever text VyOS's own installer printed. */
  message: string
  /** What the app says about the default image. */
  warning?: string
  name: string
  /** Only true if VyOS has said so. */
  signatureValid: boolean
  isDefaultBoot: boolean
}

/** The last install since the app has started. */
export interface ImageInstall {
  since: string
  running: boolean
  result?: InstalledImage
  /** Also there while it is running: then it hangs. */
  error?: string
}

export interface SystemImagesResponse {
  images: SystemImage[]
  install: ImageInstall | null
}

/** Every VyOS release installed on this router. */
export function getSystemImages(signal?: AbortSignal): Promise<SystemImagesResponse> {
  return apiRequest<SystemImagesResponse>('/api/system/images', { signal })
}

/** What the configuration of the router has more or less than the copy in an
 * image: what was changed since its install. */
export interface SystemImageChanges {
  lines: RevisionDiffLine[]
  /** The running configuration has more changes, which any reboot loses. */
  unsavedChanges: boolean
  /** Another version of VyOS has written the one in the image, so that `lines` can
   * also come from a conversion. */
  otherVersion: boolean
}

export function getSystemImageChanges(name: string): Promise<SystemImageChanges> {
  return apiRequest('/api/system/images/changes', { query: { name } })
}

/** What VyOS has changed in the configuration for a new version. */
export interface SystemImageMigration {
  time?: string
  /** Tell whether it belongs to the last update: an install also copies what
   * older ones have left behind. */
  fromVersion?: string
  toVersion?: string
  lines: RevisionDiffLine[]
  /** Whether VyOS has loaded all of it, or null if that isn't known (yet). */
  configLoaded: boolean | null
}

export function getSystemImageMigration(): Promise<SystemImageMigration> {
  return apiRequest('/api/system/images/migration')
}

export interface SystemImageActionResponse {
  /** Whatever text VyOS's own installer/delete script printed - shown
   * as-is, same convention as ContainerImageActionResponse. */
  message: string
}

/** Installs a new VyOS release - `add system image <url>`. Can
 * legitimately take many minutes to download and install a full ISO;
 * no progress reporting mid-flight, just a single request that
 * resolves once the install finishes or fails. The running image stays
 * the default boot image, and the install goes on if the page is closed. */
export function addSystemImage(url: string): Promise<InstalledImage> {
  return apiRequest<InstalledImage>('/api/system/images', { body: { url } })
}

/** Deletes an installed-but-unused VyOS release - `delete system
 * image <name>`. VyOS itself refuses to delete the currently-running
 * or default-boot image, surfaced as an ordinary error. */
export function deleteSystemImage(name: string): Promise<SystemImageActionResponse> {
  return apiRequest<SystemImageActionResponse>('/api/system/images', {
    method: 'DELETE',
    query: { name },
  })
}

/** Makes an installed VyOS release the one that boots next. Applies at once,
 * without a commit, and doesn't reboot. */
export function setDefaultSystemImage(name: string): Promise<SystemImageActionResponse> {
  return apiRequest<SystemImageActionResponse>('/api/system/images/default', { method: 'PUT', body: { name } })
}

export interface SystemUptime {
  /** VyOS's own human-formatted duration string (e.g. "3w 2d 5h 12m
   * 45s") - only non-zero units are included, so a freshly-booted
   * router's uptime can be as short as "5m 12s". */
  uptime: string
  /** Per-core-normalized load, as a percentage (0-100) - not classic
   * Unix load averages. */
  load1: number
  load5: number
  load15: number
}

export interface SystemCPU {
  cores: number
  model?: string
}

export interface SystemMemory {
  totalBytes: number
  freeBytes: number
  usedBytes: number
}

export interface SystemStorage {
  filesystem: string
  sizeBytes: number
  usedBytes: number
  availBytes: number
}

export interface SystemResources {
  uptime: SystemUptime
  cpu: SystemCPU
  memory: SystemMemory
  /** Absent when VyOS itself reports storage stats as unavailable
   * (e.g. running from a bare live CD before install) - not a request
   * failure, just nothing to show. */
  storage?: SystemStorage
  /** When VyOS was asked, in milliseconds since 1970 by the clock of the
   * backend. The same reading can come more than once. */
  measuredAt: number
}

/** Live uptime, CPU, memory, and disk usage - distinct from
 * getSystemInfo (hostname/version, which can't change without a
 * commit+reboot). */
export function getSystemResources(pollMs: number, signal?: AbortSignal): Promise<SystemResources> {
  return apiRequest<SystemResources>(`/api/system/resources?maxAge=${maxAge(pollMs)}`, { signal })
}

/** Lets the backend answer with what another tab has just loaded, so that more
 * open tabs don't mean more work for the router. A bit less than the time
 * between two polls: a single tab always gets a new reading. */
const maxAge = (pollMs: number) => pollMs - 500

export interface InterfaceAddress {
  family: string
  address: string
  prefixLen: number
  scope: string
  /** How much longer it is valid. Only for addresses with a time limit, such
   * as those from DHCP. */
  validSeconds?: number
}

export interface NetworkInterface {
  name: string
  mac?: string
  description?: string
  mtu: number
  operState: string
  adminState: string
  addresses: InterfaceAddress[]
  /** Cumulative byte counters since the interface last came up - not a
   * rate. Absent (rather than 0) when the kernel didn't report
   * statistics for this interface at all; see useLiveChartsStore
   * for how a bytes/sec rate is derived from successive polls. */
  rxBytes?: number
  txBytes?: number
  /** Packets since the interface last came up, absent like the bytes. */
  rxErrors?: number
  txErrors?: number
  rxDropped?: number
  txDropped?: number
  bond?: { mode: string }
  bondPort?: BondPort
  /** `root` is whether this router is the root bridge, which only means
   * something with STP. */
  bridge?: { stp: boolean; root: boolean }
  /** With the state as the kernel calls it, such as "forwarding". */
  bridgePort?: { bridge: string; state: string }
}

/** The state of a member of a bond. */
export interface BondPort {
  bond: string
  /** "active" or "backup". */
  state: string
  /** "up", "down", "going_down" or "going_back". */
  link: string
  /** The other end of the cable. Only in the mode 802.3ad (LACP). */
  partner?: 'ready' | 'negotiating' | 'none'
  /** How often the link failed. */
  failures: number
}

export interface InterfacesResponse {
  interfaces: NetworkInterface[]
  /** Like that of SystemResources. */
  measuredAt: number
}

/** Live interface state (MAC, assigned IPv4/IPv6 addresses, link
 * status) - distinct from interface configuration, which the Config
 * Tree/Firewall zone UI cover separately. */
export function getInterfaces(pollMs: number): Promise<InterfacesResponse> {
  return apiRequest<InterfacesResponse>(`/api/interfaces?maxAge=${maxAge(pollMs)}`)
}

/** Negotiated link of one Ethernet port. Either field is absent when
 * VyOS reports it as unknown (link down, virtual NIC). */
export interface InterfaceLink {
  speedMbps?: number
  duplex?: string
}

export interface InterfaceLinksResponse {
  /** Keyed by interface name; only Ethernet ports themselves, never
   * VLANs or virtual interfaces. */
  links: Record<string, InterfaceLink>
}

/** Costs one op-mode round trip per Ethernet port on the router - poll
 * it at the shared refresh interval, not the live-chart cadence. */
export function getInterfaceLinks(): Promise<InterfaceLinksResponse> {
  return apiRequest<InterfaceLinksResponse>('/api/interfaces/link')
}

/** What the network card of a port can do. */
export interface EthernetCard extends InterfaceLink {
  driver: string
  autoNegotiation: boolean
  /** The speeds that can be fixed, such as "1000/full". */
  modes: string[]
  /** 0 if the card has no ring buffers to change. */
  ringRxMax: number
  ringTxMax: number
  /** The offloads that can be switched, null if that isn't known. */
  offloads: string[] | null
}

/** Costs two requests to the router, so ask only for a port that the user
 * edits. */
export function getEthernetCard(name: string): Promise<EthernetCard> {
  return apiRequest(`/api/interfaces/${encodeURIComponent(name)}/card`)
}

export interface LinkChanges {
  ups: number
  downs: number
  /** By the clock of the router: "2026-12-27 23:28:26". Absent if there was
   * none. */
  lastChange?: string
  /** When the link came up. Absent if it isn't up, or if that isn't known. */
  upSince?: string
}

/** Costs one request to the router, so ask only for an interface that the
 * user looks at. */
export function getLinkChanges(name: string): Promise<LinkChanges> {
  return apiRequest(`/api/interfaces/${encodeURIComponent(name)}/link-changes`)
}

/** What a DHCP server has given to an interface of the router. */
export interface DhcpClientLease {
  interface: string
  address: string
  /** Whether the interface has the address at the moment. */
  active: boolean
  routers: string[]
  nameServers: string[]
  /** Empty if VyOS doesn't say it, like `expiry`. */
  server: string
  /** As VyOS prints it: "Tue Dec 29 00:29:00 CET 2026". */
  expiry: string
}

/** An interface that never got an answer isn't in the list. */
export function getDhcpClientLeases(): Promise<{ leases: DhcpClientLease[] }> {
  return apiRequest('/api/dhcp/client-leases')
}

/** A device behind a port of a bridge. */
export interface BridgeMac {
  macAddress: string
  /** Absent if unknown, or "Private address" if the device chose the address itself. */
  vendor?: string
  port: string
  bridge: string
}

export function getBridgeMacs(): Promise<{ macs: BridgeMac[] }> {
  return apiRequest('/api/bridges/macs')
}

export interface RouteNexthop {
  ip?: string
  interfaceName?: string
  active: boolean
  directlyConnected?: boolean
}

export interface Route {
  prefix: string
  protocol: string
  selected: boolean
  distance: number
  metric: number
  uptime?: string
  nexthops: RouteNexthop[]
}

export interface RoutesResponse {
  ipv4: Route[]
  ipv6: Route[]
}

/** The routes of a VRF, or with '' those outside of any VRF. A full BGP table
 * is a lot for the backend to hold, so open tabs share a reading of two seconds. */
export function getRoutes(vrf: string): Promise<RoutesResponse> {
  return apiRequest<RoutesResponse>('/api/routes', { query: { vrf: vrf || undefined, maxAge: String(maxAge(2500)) } })
}

/** An IPv4 route from elsewhere than the routing service. */
export interface KernelRoute {
  prefix: string
  gateway: string
  interface: string
  metric: number
  /** Whether it is the one in use for its prefix. */
  selected: boolean
}

export function getKernelRoutes(vrf: string): Promise<{ routes: KernelRoute[] }> {
  return apiRequest('/api/routes/kernel', { query: { vrf: vrf || undefined } })
}

export interface DHCPLease {
  ipAddress: string
  macAddress: string
  /** See BridgeMac. */
  vendor?: string
  state: string
  leaseStart: string
  leaseEnd: string
  remaining: string
  pool: string
  hostname: string
  origin: string
  /** The configured DHCP subnet CIDR this lease's address falls
   * under, resolved server-side - the target for "make static".
   * Empty if it couldn't be resolved, in which case "make static" is
   * unavailable for this lease. */
  subnet?: string
}

export interface DHCPLeasesResponse {
  leases: DHCPLease[]
}

/** Live DHCP leases (dynamic assignments) of the server in a VRF, or with ''
 * of the router's own - distinct from static mappings (config, read/written
 * like anything else under `service dhcp-server`). */
export function getDHCPLeases(vrf: string): Promise<DHCPLeasesResponse> {
  return apiRequest<DHCPLeasesResponse>('/api/dhcp/leases', { query: { vrf: vrf || undefined } })
}

/** An address or a prefix that the DHCPv6 server has given to a device. */
export interface Dhcpv6Lease {
  /** With its length if it is a prefix. */
  address: string
  /** Whether it is a prefix, for the network behind another router. */
  delegated: boolean
  pool: string
  hostname: string
  /** The MAC address, or the DUID if VyOS doesn't know it. */
  device: string
  /** Of the MAC address, see BridgeMac. Absent for a DUID. */
  vendor?: string
  duid: string
  state: string
  remaining: string
}

/** Those of the server in a VRF, or with '' of the router's own. */
export function getDhcpv6Leases(vrf: string): Promise<{ leases: Dhcpv6Lease[] }> {
  return apiRequest('/api/dhcpv6/leases', { query: { vrf: vrf || undefined } })
}

export interface Neighbor {
  address: string
  interface: string
  /** Empty if the device doesn't answer. */
  macAddress: string
  /** See BridgeMac. */
  vendor?: string
  /** As the kernel calls it, such as "STALE", or several with commas. */
  state: string
}

/** The ARP table for IPv4, and the NDP table for IPv6. */
export function getNeighbors(family: 'ipv4' | 'ipv6'): Promise<{ neighbors: Neighbor[] }> {
  return apiRequest(`/api/neighbors/${family}`)
}

/** What must stay reachable for this app and the internet. */
export interface AccessAddresses {
  /** Where the browser connects from, unless a proxy or NAT is in between. */
  client: string
  /** The network of the route that leads there, if it is known. */
  clientRoute: string
  /** The IPv4 gateways of that route. */
  clientGateways: string[]
  /** The IPv4 gateways of the default route. */
  gateways: string[]
  /** The interface of the route to the client, only if the backend is certain of it. */
  clientInterface?: string
  /** Whether a proxy has touched the request: then `client` is the proxy. */
  proxied?: boolean
  /** Whether the router didn't tell a part of it. */
  incomplete: boolean
  /** The port that this app listens on, which can be another one than in the address bar. */
  appPort?: number
  /** Where the API of VyOS is for this app: on the same host, in a network of its host, or anywhere. */
  apiReach?: 'local' | 'link' | 'routed'
  apiPort?: number
}

export function getAccessAddresses(): Promise<AccessAddresses> {
  return apiRequest('/api/access-addresses')
}

/** Syslog facility names `?source=facility&facility=<value>` accepts -
 * matches the backend's own `vyos.LogFacilities` list one-for-one
 * (backend/internal/vyos/logs.go), hardcoded here rather than fetched
 * since it's a fixed, VyOS-version-independent enum - the same
 * convention this app already uses for other small fixed value lists
 * (e.g. SSH key types, SNMP auth types). */
export const LOG_FACILITIES = [
  'kern', 'user', 'mail', 'daemon', 'auth', 'syslog', 'lpr', 'news',
  'uucp', 'cron', 'authpriv', 'ftp',
  'local0', 'local1', 'local2', 'local3', 'local4', 'local5', 'local6', 'local7',
] as const

/** Minimum-severity levels `?source=priority&priority=<value>` accepts
 * - matches the backend's `vyos.LogPriorities` list. "err" includes
 * err/crit/alert/emerg but not warning/notice/info/debug. */
export const LOG_PRIORITIES = [
  'emerg', 'alert', 'crit', 'err', 'warning', 'notice', 'info', 'debug',
] as const

export interface LogLines {
  /** Chronological (oldest-first) order, matching journalctl's own
   * default - the same order a human reads a log top-to-bottom. */
  lines: string[]
  /** True when more lines existed than were requested and the oldest
   * ones were cut off - the fetched lines are a tail, not the whole
   * log. */
  truncated: boolean
}

export interface GetLogsParams {
  /** One of: 'system', 'firewall', 'ssh', 'https', 'dhcp-server',
   * 'vpn', 'frr', 'facility', 'priority', 'container' - see the
   * backend's `fixedLogSources` map for the fixed ones; 'facility'/
   * 'priority'/'container' additionally require their matching
   * parameter below. */
  source: string
  facility?: string
  priority?: string
  container?: string
  /** Defaults to 500 server-side if omitted; clamped to [1, 5000]. */
  lines?: number
}

/** Fetches a bounded "last N lines" snapshot of one of this app's
 * curated log sources. There's no incremental/`--since` fetch mode in
 * VyOS's op-mode command set (see docs/architecture.md) - every call
 * re-fetches the same window from scratch; useLogs.ts's auto-poll mode
 * is what turns successive snapshots into an appending tail. */
export function getLogs(params: GetLogsParams): Promise<LogLines> {
  return apiRequest<LogLines>('/api/logs', {
    query: {
      source: params.source,
      facility: params.facility,
      priority: params.priority,
      container: params.container,
      lines: params.lines !== undefined ? String(params.lines) : undefined,
    },
  })
}

export type ConfigOpKind = 'set' | 'delete' | 'comment'

export interface ConfigOp {
  op: ConfigOpKind
  path: string[]
  value?: string
  /** Set when `value` is added to a list. VyOS uses the same command to
   * replace a single value. Only for this app, commit() removes it. */
  additive?: true
}

export interface CommitResponse {
  pendingConfirm: boolean
  /** What is left of the commit-confirm window VyOS really uses (it rounds
   * the requested seconds up to whole minutes). Only present while a
   * confirm is pending - the countdown must follow this, not the
   * seconds that were requested. */
  confirmSeconds?: number
  /** What VyOS says to the change, such as a warning, with secrets masked.
   * useCommitConfirm shows it. */
  message?: string
}

/** Applies a batch of set/delete/comment operations as a single atomic
 * commit. If confirmSeconds > 0, VyOS starts a commit-confirm timer
 * (the "safe apply" mechanism): call confirmCommit before it expires,
 * or VyOS undoes the change (see hooks/useUndoNotice.ts). */
export function commit(ops: ConfigOp[], confirmSeconds?: number): Promise<CommitResponse> {
  return apiRequest<CommitResponse>('/api/config/commit', {
    body: {
      // The backend rejects unknown fields, and VyOS takes an empty value only as a word of the path.
      ops: ops.map(({ op, path, value }) =>
        op === 'set' && value === '' ? { op, path: [...path, ''] } : { op, path, value },
      ),
      confirmSeconds: confirmSeconds || undefined,
    },
  })
}

export function confirmCommit(signal?: AbortSignal): Promise<void> {
  return apiRequest<void>('/api/config/commit/confirm', { method: 'POST', signal })
}

/** Persists the current running configuration to disk (/config/config.boot).
 * This is the app's "Save" action, independent of Commit. The backend
 * rejects any client-chosen destination, so there is nothing to pass. */
export function save(): Promise<void> {
  return apiRequest<void>('/api/config/save', { method: 'POST' })
}

/** Discards the running configuration's divergence from the last
 * saved one - replaces the entire running configuration with whatever
 * is currently saved on disk (/config/config.boot). Shares the same
 * commit-confirm mechanism as commit()/importConfig() - a non-zero
 * confirmSeconds starts VyOS's auto-revert timer, and a pendingConfirm
 * result is confirmed via the same confirmCommit() as any other
 * commit. See store/unsavedCommit.ts's own doc comment for the
 * broader "committed but not saved" feature this is part of. */
export function rollback(confirmSeconds?: number): Promise<CommitResponse> {
  return apiRequest<CommitResponse>('/api/config/rollback', {
    body: { confirmSeconds: confirmSeconds || undefined },
  })
}

export type ImportMode = 'merge' | 'load'

/** Applies an uploaded configuration file - 'merge' overlays it onto
 * the current running config (nothing removed); 'load' fully replaces
 * the candidate config (can lock the caller out of the HTTPS API, and
 * therefore this app, if the file doesn't include a working `service
 * https` setup). Shares the same commit-confirm mechanism as commit()
 * - use confirmCommit() to confirm a pendingConfirm result here too,
 * VyOS treats it as the same underlying timer regardless of which
 * endpoint started it. */
export function importConfig(
  content: string,
  mode: ImportMode,
  confirmSeconds?: number,
): Promise<CommitResponse> {
  return apiRequest<CommitResponse>('/api/config/import', {
    body: { content, mode, confirmSeconds: confirmSeconds || undefined },
  })
}

/** The running configuration with all secrets, for a backup file that
 * importConfig() can load. Fails with 403 if it isn't the password of the
 * login. Don't keep the result. */
export function getBackup(password: string): Promise<SavedFile> {
  return apiRequest('/api/config/backup', { body: { password } })
}

/** A configuration that VyOS keeps in its archive. Number 0 is the running
 * one, and each commit shifts all numbers. */
export interface Revision {
  number: number
  /** By the clock of the router: "2026-12-28 13:20:29". */
  time: string
  user: string
  /** VyOS's word for the way, such as "vyos-http-api", "cli" or "init". */
  via: string
}

/** Fails with an error for isNotConfigured if VyOS doesn't keep any. */
export function getRevisions(): Promise<{ revisions: Revision[] }> {
  return apiRequest('/api/config/revisions')
}

/** A revision as it is in the list that the user has seen. `newest` is the
 * time of the first one in it. The backend refuses with 409 if the numbers
 * have shifted since. */
export type ListedRevision = Pick<Revision, 'number' | 'time'> & { newest: string }

/** A setting that is removed or added: the words of its path and its value.
 * Secrets are masked. */
export interface RevisionDiffLine {
  added: boolean
  words: string[]
}

/** What a commit has changed, or with `restore` what restoring the revision
 * would change now. */
export function getRevisionDiff(
  { number, time, newest }: ListedRevision,
  restore: boolean,
): Promise<{ lines: RevisionDiffLine[] }> {
  return apiRequest(`/api/config/revisions/${number}/diff`, {
    query: { time, newest, restore: restore ? 'true' : undefined },
  })
}

/** Replaces the running configuration with a revision, with the same
 * commit-confirm mechanism as commit(). */
export function restoreRevision(
  { number, time, newest }: ListedRevision,
  confirmSeconds?: number,
): Promise<CommitResponse> {
  return apiRequest<CommitResponse>(`/api/config/revisions/${number}/restore`, {
    body: { time, newest, confirmSeconds: confirmSeconds || undefined },
  })
}

/** A container on the router. The backend leaves out everything that could
 * contain a secret. */
export interface ContainerState {
  name: string
  /** Podman's own word, such as "running". */
  state: string
  /** Absent without a health check. */
  health?: 'healthy' | 'unhealthy' | 'starting'
  /** How long it has been running by the clock of the router: "3 days". */
  upFor?: string
  exitCode: number
  restarts: number
}

export function getContainerStates(): Promise<{ containers: ContainerState[] }> {
  return apiRequest('/api/container/states')
}

/** A tunnel of a site-to-site peer. The time and the rounded sizes count from
 * the last key change. */
export interface IpsecTunnel {
  /** The name in strongSwan, see activeTunnels in vpnTunnelState.ts. */
  name: string
  /** Empty if VyOS doesn't say it clearly. */
  state: 'up' | 'down' | ''
  upFor?: string
  received?: string
  sent?: string
}

export function getIpsecTunnels(): Promise<{ tunnels: IpsecTunnel[] }> {
  return apiRequest('/api/vpn/ipsec/tunnels')
}

/** Another router that a DMVPN tunnel of this router knows. */
export interface DmvpnPeer {
  interface: string
  /** The word of FRR, see PEER_KINDS in DmvpnPage.tsx. */
  kind: string
  /** In the tunnel. */
  address: string
  publicAddress?: string
}

export function getDmvpnPeers(): Promise<{ peers: DmvpnPeer[] }> {
  return apiRequest('/api/vpn/dmvpn/peers')
}

/** The state of a peer. The texts are rounded sizes such as "1.21 MiB". */
export interface WireguardPeerStatus {
  publicKey: string
  /** By the clock of the router. Absent if there never was one. */
  lastHandshakeSeconds?: number
  received?: string
  sent?: string
}

/** The interfaces on the router. Disabled peers are missing. */
export interface WireguardStatus {
  name: string
  publicKey: string
  peers: WireguardPeerStatus[]
}

export function getWireguardStatus(): Promise<{ interfaces: WireguardStatus[] }> {
  return apiRequest('/api/interfaces/wireguard')
}

/** A device that is connected to a Wi-Fi network of this router. The names of
 * the numbers are as the router sees it, in bytes. */
export interface WirelessDevice {
  mac: string
  /** See BridgeMac. */
  vendor?: string
  /** In dBm. Absent if the card doesn't tell. */
  signal?: number
  received: number
  sent: number
}

export function getWirelessDevices(): Promise<{ interfaces: { name: string; devices: WirelessDevice[] }[] }> {
  return apiRequest('/api/interfaces/wireless')
}

/** The reception of a mobile modem. What it doesn't tell is absent. */
export interface Modem {
  interface: string
  /** Such as "lte". */
  technology?: string
  /** Such as "67%". */
  signal?: string
  operator?: string
}

/** Without modems that don't answer. Older versions of VyOS never do. */
export function getModems(): Promise<{ modems: Modem[] }> {
  return apiRequest('/api/interfaces/wwan')
}

/** A client that is connected to an OpenVPN server of this router. This is
 * personal data: don't store it in the browser. */
export interface OpenvpnConnection {
  /** The common name of the certificate. Several clients can have the same. */
  name: string
  address: string
  remoteAddress: string
  received: string
  sent: string
  /** By the clock of the router: "2026-12-28 23:57:04". */
  connectedSince: string
}

export function getOpenvpnServers(): Promise<{ servers: { name: string; clients: OpenvpnConnection[] }[] }> {
  return apiRequest('/api/interfaces/openvpn')
}

export type VpnServerKind = 'ipsec' | 'openconnect' | AccelPppKind

/** Someone who is connected, with the texts that VyOS prints. This is
 * personal data: don't store it in the browser. */
export interface VpnUser {
  name: string
  address: string
  remoteAddress: string
  connectedFor: string
  /** Empty if it isn't known. */
  received: string
  sent: string
}

export function getVpnUsers(server: VpnServerKind): Promise<{ running: boolean; users: VpnUser[] }> {
  return apiRequest(`/api/vpn/users/${server}`)
}

/** What a rule has matched since VyOS last reset its counter, or what a
 * connection has transferred. */
export interface Hits {
  packets: number
  bytes: number
}

/** By rule number. Rules without a counter are missing. */
export type RuleHits = Partial<Record<string, Hits>>

/** The hits of all rulesets, by their path below `firewall`, such as "ipv4
 * name GUESTS". Those of the default action are at "default". */
export function getFirewallHits(): Promise<{ rulesets: Partial<Record<string, RuleHits>> }> {
  return apiRequest('/api/firewall/hits')
}

export function getNATHits(root: 'nat' | 'nat66', side: 'source' | 'destination'): Promise<{ rules: RuleHits }> {
  return apiRequest(`/api/${root}/${side}/hits`)
}

/** A connection whose source or destination the router translates now. This is
 * personal data: don't store it in the browser. */
export interface NATTranslation extends AddressConnection {
  /** From the source, and the answers. Missing if the router doesn't count. */
  sent?: Hits
  received?: Hits
  /** Until the router forgets the connection if it stays quiet. */
  expiresSeconds?: number
}

/** What is missing doesn't filter. */
export interface NATTranslationFilter {
  /** Which end of the connection is translated. */
  kind?: 'source' | 'destination'
  /** Before or after NAT, of either end. */
  address?: string
  /** Likewise, but not always the one of `address`. */
  port?: number
  /** Such as "tcp". */
  protocol?: string
}

export interface NATTranslations {
  /** How many IPv4 connections the router tracks, also without NAT. */
  tracked: number
  /** How many translations match the filter. */
  total: number
  /** The first of them. */
  translations: NATTranslation[]
  /** Whether this version of VyOS lists the traffic, if the router counts it. */
  listsTraffic: boolean
  /** Whether the router counted it for any translation, also for those that the
   * filter leaves out. */
  countsTraffic: boolean
}

/** The filter goes into the body, because the addresses of requests can end up
 * in the logs of other servers on the way. */
export function getNATTranslations(body: NATTranslationFilter): Promise<NATTranslations> {
  return apiRequest('/api/nat/translations', { body })
}

/** A BGP neighbor on the router, with the words of its routing daemon FRR. */
export interface BgpNeighborState {
  /** The address, or the interface of a neighbor configured by interface. */
  name: string
  /** Empty for the router itself. */
  vrf: string
  remoteAs: number
  /** Such as "Established" or "Active". */
  state: string
  shutDown: boolean
  /** How long it has been established by the clock of the router: "1d02h33m". */
  upFor?: string
  /** Only while the session is down. */
  lastReset?: string
  /** Only while the session is established. */
  families: { name: string; received: number; sent?: number }[]
}

export function getBgpNeighbors(): Promise<{ neighbors: BgpNeighborState[] }> {
  return apiRequest('/api/protocols/bgp/neighbors')
}

/** A neighbor of OSPF or OSPFv3 on the router. */
export interface OspfNeighbor {
  /** Empty for a configured neighbor that hasn't answered yet. */
  routerId: string
  interface: string
  /** Such as "Full" or "2-Way". */
  state: string
  /** Absent on links without these roles. */
  role?: 'DR' | 'BDR' | 'DROther'
  /** By the clock of the router: "1d02:33:04". */
  stateFor?: string
}

export function getOspfNeighbors(version: 'ospf' | 'ospfv3', vrf: string): Promise<{ neighbors: OspfNeighbor[] }> {
  return apiRequest(`/api/protocols/${version}/neighbors`, { query: { vrf: vrf || undefined } })
}

/** A neighbor of IS-IS or OpenFabric on the router, for one interface and level. */
export interface IsisNeighbor {
  /** Its host name, or its system ID until it is known. */
  name: string
  interface: string
  /** Only for OpenFabric. */
  domain?: string
  /** 3 for both. */
  level: number
  /** "Up", "Initializing" or "Down". */
  state: string
}

export function getIsisNeighbors(protocol: 'isis' | 'openfabric', vrf: string): Promise<{ neighbors: IsisNeighbor[] }> {
  return apiRequest(`/api/protocols/${protocol}/neighbors`, { query: { vrf: vrf || undefined } })
}

/** A BFD session on the router, also one that a route or a routing protocol
 * has started. */
export interface BfdSession {
  peer: string
  /** Absent for the default one. */
  vrf?: string
  interface?: string
  /** "up", "down", "init" or "shutdown". */
  state: string
  /** How long it has been up or down, by the clock of the router. */
  stateFor?: string
  /** Why it went down, in the words of the routing service. */
  reason?: string
  /** In milliseconds, only while it is up. */
  detectionTime?: number
  /** Whether it has an entry of its own in the configuration. */
  configured: boolean
}

export function getBfdSessions(): Promise<{ sessions: BfdSession[] }> {
  return apiRequest('/api/protocols/bfd/sessions')
}

/** A router that sends RIP or RIPng packets to this one. */
export interface RipNeighbor {
  address: string
  /** Refused, for example for a wrong password. */
  badPackets: number
  badRoutes: number
  /** How long ago its last packet came, by the clock of the router. */
  lastHeard: string
}

export function getRipNeighbors(version: 'rip' | 'ripng'): Promise<{ neighbors: RipNeighbor[] }> {
  return apiRequest(`/api/protocols/${version}/neighbors`)
}

export interface BabelNeighbor {
  address: string
  interface: string
  /** "oneWay" if the neighbor doesn't hear this router. */
  state: 'connected' | 'oneWay' | 'lost'
  cost: number
  /** In milliseconds, or 0 if it isn't measured. */
  rtt: number
}

export function getBabelNeighbors(): Promise<{ neighbors: BabelNeighbor[] }> {
  return apiRequest('/api/protocols/babel/neighbors')
}

/** The RPKI caches that are connected now, of a VRF or with '' of the router
 * itself. */
export function getRpkiConnections(vrf: string): Promise<{ connected: { host: string; port: string }[] }> {
  return apiRequest('/api/protocols/rpki/connections', { query: { vrf: vrf || undefined } })
}

export interface LdpNeighbor {
  routerId: string
  family: 'ipv4' | 'ipv6'
  /** "heard" if there is no session with it. */
  state: 'connected' | 'connecting' | 'heard' | 'unknown'
  /** How long it has been connected, by the clock of the router. */
  uptime?: string
  /** The interfaces on which it is heard, or its address if it isn't a direct
   * neighbor. */
  sources: string[]
}

export function getLdpNeighbors(): Promise<{ neighbors: LdpNeighbor[] }> {
  return apiRequest('/api/protocols/ldp/neighbors')
}

/** How many labels from LDP the router uses. VyOS lists all of them for it. */
export function getLdpLabelCount(): Promise<{ count: number }> {
  return apiRequest('/api/protocols/ldp/labels')
}

export function getSrv6Locators(): Promise<{ locators: { name: string; prefix: string; up: boolean }[] }> {
  return apiRequest('/api/protocols/srv6/locators')
}

/** A group that the router receives on an interface, or with PIM one that a
 * device there wants. */
export interface MulticastGroup {
  interface: string
  address: string
}

export interface IgmpProxyStatus {
  /** False if it is paused or has given up. */
  running: boolean
  /** The multicast traffic since the start of the proxy. */
  interfaces: { name: string; packetsIn: number; packetsOut: number; bytesIn: string; bytesOut: string }[]
  groups: MulticastGroup[]
}

export function getIgmpProxyStatus(): Promise<IgmpProxyStatus> {
  return apiRequest('/api/protocols/igmp-proxy/status')
}

export interface PimStatus {
  /** False if the service for IPv4 has stopped. */
  running: boolean
  /** Other routers, and by the clock of the router how long they are there. */
  neighbors: { address: string; interface: string; uptime: string }[]
  rendezvousPoints: {
    address: string
    /** A range of groups, or the name of a prefix list. */
    groups: string
    /** Empty if no route leads to it. */
    interface: string
    /** Whether it is this router. */
    self: boolean
    /** Whether another router has announced it. */
    learned: boolean
  }[]
  groups: MulticastGroup[]
}

export function getPimStatus(version: 'pim' | 'pim6'): Promise<PimStatus> {
  return apiRequest(`/api/protocols/${version}/status`)
}

/** What the router does with a time server. "wrong" and "variable" ones are
 * not used, and "unusable" ones don't answer or aren't checked yet. Empty if
 * it isn't known. */
export type NtpSourceState = 'current' | 'combined' | 'notCombined' | 'unusable' | 'wrong' | 'variable' | ''

export interface NtpSource {
  /** Can differ from the name in the configuration. */
  name: string
  /** Whether VyOS has cut the end of the name off. */
  truncated?: boolean
  state: NtpSourceState
}

export interface NtpStatus {
  /** "local" while the router only follows its own clock, and empty if it
   * isn't known. */
  state: 'synced' | 'unsynced' | 'local' | ''
  /** The full name of the server that the clock follows. */
  source?: string
  sources: NtpSource[]
}

export function getNtpStatus(): Promise<NtpStatus> {
  return apiRequest('/api/service/ntp/status')
}

/** The last result for a host name, as VyOS prints it. */
export interface DynamicDnsResult {
  /** Empty on versions that don't say it. */
  hostname: string
  ipv4: string
  ipv4Status: string
  ipv6: string
  ipv6Status: string
  lastUpdate: string
}

export function getDynamicDnsStatus(): Promise<{ results: DynamicDnsResult[] }> {
  return apiRequest('/api/service/dns/dynamic/status')
}

/** The cache of the DNS forwarder. `size` is a text like "8.14 kbytes". */
export interface DnsForwardingStatus {
  entries: number
  maxEntries: number
  size: string
}

export function getDnsForwardingStatus(): Promise<DnsForwardingStatus> {
  return apiRequest('/api/service/dns/forwarding/status')
}

export interface LldpNeighbor {
  device: string
  localPort: string
  remotePort: string
  platform: string
}

export function getLldpNeighbors(): Promise<{ neighbors: LldpNeighbor[] }> {
  return apiRequest('/api/service/lldp/neighbors')
}

export interface VppStatus {
  /** Why VPP doesn't run, or not completely, in VyOS's words. */
  problem?: string
  interfaces: { name: string; up: boolean }[]
}

export function getVppStatus(): Promise<VppStatus> {
  return apiRequest('/api/vpp/status')
}

/** What the router runs on, in VyOS's words. Empty if VyOS doesn't know it. */
export interface Hardware {
  /** "bare metal", "container" or such as "KVM guest". */
  systemType: string
  vendor: string
  model: string
  serial: string
  bootVia: string
  /** Always empty on older versions. */
  secureBoot: string
}

export function getHardware(): Promise<Hardware> {
  return apiRequest('/api/system/hardware')
}

/** A temperature or a fan. `value` is a text like "+45.0°C" or "1180 RPM". */
export interface Sensor {
  chip: string
  name: string
  value: string
  tooHot: boolean
}

export function getSensors(): Promise<{ sensors: Sensor[] }> {
  return apiRequest('/api/system/sensors')
}

/** What a disk says about itself. What it doesn't say is missing. */
export interface Disk {
  name: string
  checkFailed: boolean
  health: 'passed' | 'failed' | ''
  /** Can be above 100. */
  percentageUsed?: number
  temperatureCelsius?: number
  powerOnHours?: number
}

export function checkDisks(): Promise<{ disks: Disk[] }> {
  return apiRequest('/api/system/disks')
}

export function getConnections(): Promise<{ count: number }> {
  return apiRequest('/api/system/connections')
}

export interface SshHostKey {
  type: string
  bits: string
  fingerprint: string
}

export function getSshHostKeys(): Promise<{ keys: SshHostKey[] }> {
  return apiRequest('/api/service/ssh/host-keys')
}

/** Addresses that failed to log in with SSH too often. */
export function getSshBlocked(): Promise<{ addresses: string[] }> {
  return apiRequest('/api/service/ssh/blocked')
}

/** Something that the router downloads. */
export interface DownloadedFile {
  present: boolean
  /** The date as VyOS lists it, such as "Dec 24 00:15" or "Nov 11 2025". */
  modified?: string
}

/** The database with the addresses of all countries. */
export function getGeoipDatabase(): Promise<DownloadedFile> {
  return apiRequest('/api/firewall/geoip-database')
}

/** The rules that Suricata has downloaded. */
export function getSuricataRules(): Promise<DownloadedFile> {
  return apiRequest('/api/service/suricata/rules')
}

/** The categories of websites that the router has downloaded for the URL filter. */
export interface WebproxyLists {
  categories: string[]
  /** See DownloadedFile. */
  modified?: string
}

export function getWebproxyLists(): Promise<WebproxyLists> {
  return apiRequest('/api/service/webproxy/lists')
}

/** An address that a firewall rule has added to a dynamic group. */
export interface DynamicGroupMember {
  group: string
  address: string
  /** Missing if it stays in the group. */
  expiresSeconds?: number
}

export function getDynamicGroupMembers(): Promise<{ members: DynamicGroupMember[] }> {
  return apiRequest('/api/firewall/dynamic-groups/members')
}

/** The version that the update address offers, which isn't always newer. */
export interface SystemUpdate {
  installed: string
  offered: string
  /** The image. Absent if there is none to show. */
  url?: string
}

/** Makes the router contact its update address: only call it when the user
 * asks for it. */
export function checkSystemUpdate(): Promise<SystemUpdate> {
  return apiRequest('/api/system/images/check-update', { method: 'POST' })
}

export interface ContainerImage {
  id: string
  /** Whichever of podman's own "Names"/"RepoTags" fields was
   * populated (see backend/internal/vyos/container_image.go) -
   * `["<none>"]` for an untagged image. */
  tags: string[]
  sizeBytes: number
  containers: number
  /** Unix seconds - do `new Date(createdAt * 1000)` for a Date. */
  createdAt: number
}

export interface ContainerImagesResponse {
  images: ContainerImage[]
}

/** Locally-present container images (`show container image json`) -
 * distinct from the Container config pages' container/network/registry
 * definitions, which can reference an image that hasn't actually been
 * pulled onto the router yet. */
export function getContainerImages(): Promise<ContainerImagesResponse> {
  return apiRequest<ContainerImagesResponse>('/api/container/images')
}

export interface ContainerImageActionResponse {
  /** Whatever text VyOS's own script printed (pull progress/result,
   * often empty for a delete) - shown as-is, not reshaped. */
  message: string
}

/** Pulls (downloads) a container image onto the router - `add
 * container image <name>` (`podman image pull <name>`). Can
 * legitimately take several minutes for a large image over a slow
 * uplink; there's no progress reporting mid-flight (VyOS's own REST
 * endpoint is fully synchronous), just a single request that resolves
 * once the pull finishes or fails. */
export function pullContainerImage(name: string): Promise<ContainerImageActionResponse> {
  return apiRequest<ContainerImageActionResponse>('/api/container/images', { body: { name } })
}

/** Deletes a locally-present image - `delete container image <name>`.
 * VyOS itself refuses (with a descriptive error surfaced as-is) if the
 * image is currently in use by a running container. There is no
 * force-delete option: VyOS's REST API has no way to reach the CLI's
 * `... force` variant (see DeleteContainerImage's own doc comment on
 * the backend). */
export function deleteContainerImage(name: string): Promise<ContainerImageActionResponse> {
  return apiRequest<ContainerImageActionResponse>('/api/container/images', {
    method: 'DELETE',
    query: { name },
  })
}

/** POST /api/container/images/check-update's response. When `enabled`
 * is false (the CONTAINER_UPDATE_CHECKS_ENABLED default), every other
 * field is left at its zero value and the backend never contacted a
 * registry at all. */
export interface ContainerImageUpdateCheck {
  enabled: boolean
  /** The submitted image's own tag ("latest" if none was given
   * explicitly). */
  currentTag: string
  /** False when currentTag isn't a version tag this app knows how to
   * compare (e.g. "latest", a branch name, or a digest-pinned
   * reference) - no update comparison was possible at all.
   * Distinguishes "checked, you're up to date" from "can't check this
   * tag", which otherwise look identical (updateAvailable=false, no
   * latestTag). */
  recognized: boolean
  /** The newest tag found sharing currentTag's exact "flavor"
   * (leading "v", suffix, patch-presence) - '' if none is newer, or
   * recognized is false. */
  latestTag: string
  /** Only ever true when recognized is also true. */
  updateAvailable: boolean
  /** The full image reference to pull/queue if the suggested update
   * is accepted - '' unless updateAvailable is true. */
  newImageRef: string
  /** True when the suggested update crosses a major version; omitted
   * by the backend when false. */
  majorUpdate?: boolean
}

/** Checks whether image has a newer tag published on its registry -
 * see docs/architecture.md's "Container image update checks" section.
 * Unlike self-upgrade's own check (cached server-side and safe to
 * call repeatedly), this contacts whatever registry the image's own
 * host resolves to on every call - callers should only invoke this on
 * an explicit user action (a "Check for update" button), never
 * automatically/on page load. */
export function checkContainerImageUpdate(image: string): Promise<ContainerImageUpdateCheck> {
  return apiRequest<ContainerImageUpdateCheck>('/api/container/images/check-update', { body: { image } })
}

/** One interface's live health-check state from `show wan-load-
 * balance` - distinct from `load-balancing wan interface-health
 * <ifname>` configuration, which the Config Tree/Load-balancing pages
 * read/write like anything else. LastStatusChange/LastSuccess/
 * LastFailure are kept exactly as VyOS's own op-mode script formatted
 * them (an absolute timestamp, "N/A", or a duration-since string like
 * "2:15:00.123456") rather than reparsed. */
export interface WANInterfaceStatus {
  interface: string
  active: boolean
  lastStatusChange: string
  lastSuccess: string
  lastFailure: string
  failures: number
}

export function getWANLoadBalanceStatus(): Promise<{ interfaces: WANInterfaceStatus[] }> {
  return apiRequest<{ interfaces: WANInterfaceStatus[] }>('/api/load-balancing/wan/status')
}

/** One row (a frontend, backend, or backend server) from `show
 * load-balancing haproxy` - VyOS's own op-mode script already
 * formats ReqRate/RespTime/LastChange with their units (e.g. "2 ms",
 * "23m54s"), kept as-is rather than reparsed. */
export interface HAProxyStatusRow {
  proxyName: string
  role: string
  status: string
  reqRate: string
  respTime: string
  lastChange: string
}

export function getHAProxyStatus(): Promise<{ rows: HAProxyStatusRow[] }> {
  return apiRequest<{ rows: HAProxyStatusRow[] }>('/api/load-balancing/haproxy/status')
}

/** One row of `show vrrp` - VyOS's own op-mode code already formats
 * Priority/LastTransition as display-ready strings (LastTransition is
 * a human-readable duration like "2s", not a timestamp), kept as-is. */
export interface VRRPGroupStatus {
  name: string
  interface: string
  vrid: string
  state: string
  priority: string
  lastTransition: string
}

export function getVRRPStatus(): Promise<{ groups: VRRPGroupStatus[] }> {
  return apiRequest<{ groups: VRRPGroupStatus[] }>('/api/high-availability/vrrp/status')
}

/** Parsed `show conntrack-sync status` - a fixed 4-line text block
 * with no JSON form (see the backend's ParseConntrackSyncStatus doc
 * comment). */
export interface ConntrackSyncStatus {
  syncInterfaces: string[]
  failoverMechanism: string
  syncGroup: string
  lastTransition: string
  expectSyncProtocols: string[]
}

export function getConntrackSyncStatus(): Promise<ConntrackSyncStatus> {
  return apiRequest<ConntrackSyncStatus>('/api/high-availability/conntrack-sync/status')
}

/** One row of `show qos shaper interface <ifname>`'s per-class stats
 * table - see the backend's ParseQosShaperStatus doc comment for the
 * important scope note (only interfaces with a `shaper`-type egress
 * policy have any data here at all). Bandwidth/MaxBw/Bytes are kept
 * exactly as VyOS's own op-mode script formatted them (e.g.
 * "1.000 Mb"). */
export interface QosShaperClassStats {
  class: string
  type: string
  bandwidth: string
  maxBw: string
  bytes: string
  packets: string
  drops: string
  queued: string
  /** How long packets wait on average. Only for CAKE. */
  delay?: string
}

export interface QosShaperStatus {
  interface: string
  policyName: string
  classes: QosShaperClassStats[]
}

export function getQosShaperStatus(ifname: string): Promise<QosShaperStatus> {
  return apiRequest<QosShaperStatus>('/api/qos/shaper-status', { query: { interface: ifname } })
}

/** The totals and the classes of `show qos cake interface <ifname>`, with
 * plain numbers of bytes. */
export function getQosCakeStatus(ifname: string): Promise<QosShaperStatus> {
  return apiRequest<QosShaperStatus>('/api/qos/cake-status', { query: { interface: ifname } })
}

/** GET /api/files/roots's response. When `enabled` is false (the
 * FILE_BROWSER_ENABLED default), `roots` is empty and FilesPage.tsx
 * shows an explanatory disabled state instead of "no browsable
 * directories". */
export interface FileBrowserRootsResponse {
  enabled: boolean
  roots: string[]
}

/** The closed set of directories the Files page will browse under -
 * matches the backend's own fileBrowserRoots exactly (served by
 * getFileBrowserRoots() below, not hardcoded here, unlike
 * LOG_FACILITIES/LOG_PRIORITIES - those are fixed, VyOS-version-
 * independent enums worth duplicating; the browsable roots are this
 * app's own choice, so fetching them keeps a single source of truth). */
export function getFileBrowserRoots(): Promise<FileBrowserRootsResponse> {
  return apiRequest<FileBrowserRootsResponse>('/api/files/roots')
}

export interface FileBrowserEntry {
  name: string
  isDir: boolean
  /** The backend refuses to open it. */
  blocked?: boolean
  /** ls -hlFGL's permission string, e.g. "drwxr-xr-x" - shown as-is,
   * not reinterpreted. */
  permissions: string
  /** Human-readable, as `ls -h` printed it (e.g. "4.0K") - not a
   * precise byte count. */
  size: string
  /** As `ls` printed it (e.g. "Jan  1 00:00") - VyOS/`ls` omits the
   * year for anything from roughly the last 6 months, so this is
   * shown verbatim rather than guessed into a full date. */
  modified: string
  /** Set only for a symbolic link - the entry's other fields (isDir,
   * size, ...) already describe the link's *target* (`-L`
   * dereferences), not the link itself. */
  linkTarget?: string
}

/** Discriminated union (on isDirectory) of a directory listing
 * (entries populated) or a file view (every other optional field
 * populated) - GET /api/files returns whichever `show file <path>`
 * decided the path was. `enabled` is false (with every other field
 * left at its zero value) when FILE_BROWSER_ENABLED is off - the same
 * convention as FileBrowserRootsResponse above. */
export interface FileBrowserResult {
  enabled: boolean
  path: string
  isDirectory: boolean
  entries?: FileBrowserEntry[]
  type?: string
  owner?: string
  permissions?: string
  modified?: string
  isBinary?: boolean
  content?: string
  /** True when this file's content was cut short at the backend's own
   * size cap - VyOS's `show file` has no size limit of its own at
   * all, so a pathologically large file's full content/hexdump was
   * still generated server-side before being truncated down here. */
  truncated?: boolean
  /** Why there is no content. */
  hidden?: string
}

/** Views a file or lists a directory under one of the browsable roots
 * (see getFileBrowserRoots()) - `show file <path>`. Read-only: VyOS's
 * REST API has no supported way to write arbitrary file content back
 * to an arbitrary path, only importConfig()'s config.boot-specific,
 * schema-validated save/load/merge. */
export function getFile(path: string): Promise<FileBrowserResult> {
  return apiRequest<FileBrowserResult>('/api/files', { query: { path } })
}

/** One `pki certificate <name>`/`pki ca <name>`'s parsed validity
 * window - `notBefore`/`notAfter` are ISO-8601 strings (backend-parsed
 * from the stored certificate's X.509 fields, since certificate
 * expiry can't be determined from the raw config tree alone).
 * `notBefore`/`notAfter` are both absent (and `error` set instead)
 * when the entry has no certificate stored yet or it couldn't be
 * parsed - this app's PKI area allows creating a name before pasting
 * in its certificate PEM, so that's an expected, non-alarming case,
 * not shown as an error in the UI (see ExpiryBadge.tsx). */
export interface PKIExpiryEntry {
  name: string
  notBefore?: string
  notAfter?: string
  error?: string
  /** Only for a CA: why it can't sign anything. */
  cantSign?: string
  /** Whether a CA can also sign other CAs. */
  signsCAs?: boolean
  /** Only for a CA: those on the router that signed it. Not for a self-signed one. */
  issuedBy?: string[]
}

export interface PKIExpiryResponse {
  certificates: PKIExpiryEntry[]
  cas: PKIExpiryEntry[]
}

/** Validity windows for every configured PKI certificate and CA -
 * parsed server-side from the same certificate PEM the generic
 * config-tree fetch already exposes unmasked (certificates aren't
 * masked, see pkiTypes.ts's own doc comment), since determining
 * expiry needs real X.509 parsing the frontend doesn't do itself. */
export function getPKIExpiry(): Promise<PKIExpiryResponse> {
  return apiRequest<PKIExpiryResponse>('/api/pki/expiry')
}

export type PKICertificateKind = 'ca' | 'server' | 'client'
export type PKIKeyType = 'ec-p256' | 'rsa-2048' | 'rsa-4096'

/** As VyOS stores them, without the BEGIN and END lines. */
export interface GeneratedCertificate {
  certificate: string
  privateKey: string
}

/** Creates a certificate and its key. Changes nothing on the router. Without
 * `signWith`, the name of a CA on the router, it is self-signed. It expires
 * with that CA at the latest. */
export function generateCertificate(request: {
  kind: PKICertificateKind
  commonName: string
  altNames: string[]
  days: number
  keyType: PKIKeyType
  signWith?: string
}): Promise<GeneratedCertificate> {
  return apiRequest('/api/pki/generate', { body: request })
}

/** Creates a key pair without a certificate. Changes nothing on the router. The
 * public key of `ssh` is a line with its type in front. */
export function generateKeyPair(kind: 'key-pair' | 'ssh'): Promise<{ publicKey: string; privateKey: string }> {
  // The type and size that VyOS suggests. OpenSSH keys can have no other type.
  return apiRequest('/api/pki/generate', { body: { kind, keyType: 'rsa-2048' } })
}

export interface GeneratedCrl {
  crl: string
  /** The lists on the router that are from the same CA. */
  replaces: string[]
}

/** Creates a revocation list from the certificates that are marked as revoked
 * on the router. Changes nothing there. */
export function createRevocationList(ca: string): Promise<GeneratedCrl> {
  return apiRequest('/api/pki/crl', { body: { ca } })
}

/** A certificate of the router as a PEM file, with its chain and its private
 * key. Fails with 403 if it isn't the password of the login. Don't keep the
 * result. */
export function exportCertificate(name: string, password: string): Promise<SavedFile> {
  return apiRequest('/api/pki/export', { body: { name, password } })
}

/** A file that the browser saves. */
interface SavedFile {
  fileName: string
  content: string
}

export interface OpenvpnClientCertificates {
  /** Why there is no file for any client of this server. */
  problem?: string
  /** All of the router, with the reason if a client can't use one. */
  certificates: { name: string; problem?: string }[]
}

export function getOpenvpnClientCertificates(name: string): Promise<OpenvpnClientCertificates> {
  return apiRequest(`/api/interfaces/openvpn/${encodeURIComponent(name)}/client-certificates`)
}

/** The file with which a client connects to an OpenVPN server of the router,
 * with its private key. */
export function createOpenvpnClientFile(
  name: string,
  request: { certificate: string; address: string; password: string },
): Promise<SavedFile> {
  return apiRequest(`/api/interfaces/openvpn/${encodeURIComponent(name)}/client-file`, { body: request })
}

/** "ios" is for all Apple devices. */
export type ProfileSystem = 'ios' | 'windows'

export interface IpsecProfileInfo {
  /** Why there is no profile for a system. */
  problems: Partial<Record<ProfileSystem, string>>
  /** Those in the certificate of the router. Windows accepts no others. */
  windowsAddresses: string[]
}

/** For which systems a connection on the router can have a profile. */
export function getIpsecProfileInfo(connection: string): Promise<IpsecProfileInfo> {
  return apiRequest(`/api/vpn/ipsec/profile/${encodeURIComponent(connection)}`)
}

/** The settings of an IPsec connection for the VPN client of a system. */
export function createIpsecProfile(request: {
  connection: string
  system: ProfileSystem
  address: string
}): Promise<SavedFile> {
  return apiRequest('/api/vpn/ipsec/profile', { body: request })
}

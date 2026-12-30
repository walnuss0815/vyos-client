import { BGP_FAMILIES, bgpPath, type BgpFamily } from './bgpForm'
import { bgpFamilyPath } from './bgpNetworkForm'
import { entryOps, fieldOps, readEntries, readFields, type EntryOpsOptions, type FieldPaths } from './configOps'
import { child } from './configTree'
import type { ConfigOp } from './vyosApi'

export interface PrefixDistance {
  prefix: string
  distance: string
}

/** Distances of the routes, in the order in which VyOS has them. */
export interface BgpDistances {
  external: string
  internal: string
  local: string
  prefixes: PrefixDistance[]
}

export interface BgpFamilySettings extends BgpDistances {
  pathsExternal: string
  pathsInternal: string
}

export interface ListenRange {
  prefix: string
  peerGroup: string
}

/** What MPLS does on an interface for BGP. */
export interface MplsInterface {
  name: string
  forwarding: boolean
  multiDomain: boolean
}

export interface BmpTarget {
  name: string
  address: string
  port: string
  sourceInterface: string
  minRetry: string
  maxRetry: string
  mirror: boolean
  ipv4Before: boolean
  ipv4After: boolean
  ipv4Table: boolean
  ipv6Before: boolean
  ipv6After: boolean
  ipv6Table: boolean
}

export interface BgpSettings {
  systemAs: string
  routerId: string
  logChanges: boolean
  gracefulRestart: boolean
  stalepathTime: string
  multipathAnyPath: boolean

  keepalive: string
  holdtime: string
  minimumHoldtime: string
  conditionalTimer: string
  tcpIdle: string
  tcpInterval: string
  tcpProbes: string
  maxDelay: string
  establishWait: string

  localPref: string
  alwaysCompareMed: boolean
  deterministicMed: boolean
  med: string[]
  ignoreAsPath: boolean
  confedAsPath: boolean
  compareRouterId: boolean
  multipathAnyType: boolean
  bandwidth: string

  requiresPolicy: boolean
  networkImportCheck: boolean
  suppressFibPending: boolean
  rejectAsSets: boolean
  noSuppressDuplicates: boolean
  allowMartianNexthop: boolean
  noConnectedCheck: boolean
  labeledUnicast: string

  shutdown: boolean
  gracefulShutdown: boolean
  fastConvergence: boolean
  noFastFailover: boolean
  noHardReset: boolean
  noAutoRa: boolean
  asNotation: string
  /** These two only exist for the router itself, not in a VRF. */
  inputQueue: string
  outputQueue: string

  clusterId: string
  noClientReflection: boolean
  reflectorOutboundPolicy: boolean

  confederationId: string
  confederationPeers: string[]

  dampeningHalfLife: string
  dampeningReuse: string
  dampeningSuppress: string
  dampeningMaximum: string

  /** VyOS has them in another place too. They are only for IPv4. */
  distances: BgpDistances
  ipv4: BgpFamilySettings
  ipv6: BgpFamilySettings
  ipv4Multicast: BgpDistances
  ipv6Multicast: BgpDistances
  /** VyOS has these only for IPv4. */
  labeledPathsExternal: string
  labeledPathsInternal: string

  mplsInterfaces: MplsInterface[]
  flowspecIpv4: string[]
  flowspecIpv6: string[]

  listenLimit: string
  listenRanges: ListenRange[]
  bmpBuffer: string
  bmpTargets: BmpTarget[]
}

type Fields = Omit<
  BgpSettings,
  'distances' | BgpFamily | (typeof MULTICAST)[number]['key'] | 'mplsInterfaces' | 'listenRanges' | 'bmpTargets'
>

const MULTICAST = [
  { key: 'ipv4Multicast', node: 'ipv4-multicast' },
  { key: 'ipv6Multicast', node: 'ipv6-multicast' },
] as const

const PATHS: FieldPaths<Fields> = {
  systemAs: ['system-as'],
  routerId: ['parameters', 'router-id'],
  logChanges: ['parameters', 'log-neighbor-changes'],
  gracefulRestart: ['parameters', 'graceful-restart'],
  stalepathTime: ['parameters', 'graceful-restart', 'stalepath-time'],
  multipathAnyPath: ['parameters', 'bestpath', 'as-path', 'multipath-relax'],

  keepalive: ['timers', 'keepalive'],
  holdtime: ['timers', 'holdtime'],
  minimumHoldtime: ['parameters', 'minimum-holdtime'],
  conditionalTimer: ['parameters', 'conditional-advertisement', 'timer'],
  tcpIdle: ['parameters', 'tcp-keepalive', 'idle'],
  tcpInterval: ['parameters', 'tcp-keepalive', 'interval'],
  tcpProbes: ['parameters', 'tcp-keepalive', 'probes'],
  maxDelay: ['parameters', 'update-delay', 'max-delay'],
  establishWait: ['parameters', 'update-delay', 'establish-wait'],

  localPref: ['parameters', 'default', 'local-pref'],
  alwaysCompareMed: ['parameters', 'always-compare-med'],
  deterministicMed: ['parameters', 'deterministic-med'],
  med: ['parameters', 'bestpath', 'med'],
  ignoreAsPath: ['parameters', 'bestpath', 'as-path', 'ignore'],
  confedAsPath: ['parameters', 'bestpath', 'as-path', 'confed'],
  compareRouterId: ['parameters', 'bestpath', 'compare-routerid'],
  multipathAnyType: ['parameters', 'bestpath', 'peer-type', 'multipath-relax'],
  bandwidth: ['parameters', 'bestpath', 'bandwidth'],

  requiresPolicy: ['parameters', 'ebgp-requires-policy'],
  networkImportCheck: ['parameters', 'network-import-check'],
  suppressFibPending: ['parameters', 'suppress-fib-pending'],
  rejectAsSets: ['parameters', 'reject-as-sets'],
  noSuppressDuplicates: ['parameters', 'no-suppress-duplicates'],
  allowMartianNexthop: ['parameters', 'allow-martian-nexthop'],
  noConnectedCheck: ['parameters', 'disable-ebgp-connected-route-check'],
  labeledUnicast: ['parameters', 'labeled-unicast'],

  shutdown: ['parameters', 'shutdown'],
  gracefulShutdown: ['parameters', 'graceful-shutdown'],
  fastConvergence: ['parameters', 'fast-convergence'],
  noFastFailover: ['parameters', 'no-fast-external-failover'],
  noHardReset: ['parameters', 'no-hard-administrative-reset'],
  noAutoRa: ['parameters', 'no-ipv6-auto-ra'],
  asNotation: ['parameters', 'as-notation'],
  inputQueue: ['parameters', 'input-queue-limit'],
  outputQueue: ['parameters', 'output-queue-limit'],

  clusterId: ['parameters', 'cluster-id'],
  noClientReflection: ['parameters', 'no-client-to-client-reflection'],
  reflectorOutboundPolicy: ['parameters', 'route-reflector-allow-outbound-policy'],

  confederationId: ['parameters', 'confederation', 'identifier'],
  confederationPeers: ['parameters', 'confederation', 'peers'],

  dampeningHalfLife: ['parameters', 'dampening', 'half-life'],
  dampeningReuse: ['parameters', 'dampening', 're-use'],
  dampeningSuppress: ['parameters', 'dampening', 'start-suppress-time'],
  dampeningMaximum: ['parameters', 'dampening', 'max-suppress-time'],

  labeledPathsExternal: ['address-family', 'ipv4-labeled-unicast', 'maximum-paths', 'ebgp'],
  labeledPathsInternal: ['address-family', 'ipv4-labeled-unicast', 'maximum-paths', 'ibgp'],
  flowspecIpv4: ['address-family', 'ipv4-flowspec', 'local-install', 'interface'],
  flowspecIpv6: ['address-family', 'ipv6-flowspec', 'local-install', 'interface'],

  listenLimit: ['listen', 'limit'],
  bmpBuffer: ['bmp', 'mirror-buffer-limit'],
}

const NODES = [
  ['timers'],
  ...['conditional-advertisement', 'tcp-keepalive', 'update-delay', 'default', 'bestpath', 'confederation', 'dampening']
    .map((name) => ['parameters', name]),
  ['parameters', 'bestpath', 'peer-type'],
  ['address-family', 'ipv4-labeled-unicast', 'maximum-paths'],
  ['address-family', 'ipv4-flowspec', 'local-install'],
  ['address-family', 'ipv6-flowspec', 'local-install'],
]

const blankDistances = (): BgpDistances => ({ external: '', internal: '', local: '', prefixes: [] })
const blankFamily = (): BgpFamilySettings => ({ ...blankDistances(), pathsExternal: '', pathsInternal: '' })

export const blankBgpSettings = (): BgpSettings => ({
  systemAs: '',
  routerId: '',
  logChanges: false,
  gracefulRestart: false,
  stalepathTime: '',
  multipathAnyPath: false,
  keepalive: '',
  holdtime: '',
  minimumHoldtime: '',
  conditionalTimer: '',
  tcpIdle: '',
  tcpInterval: '',
  tcpProbes: '',
  maxDelay: '',
  establishWait: '',
  localPref: '',
  alwaysCompareMed: false,
  deterministicMed: false,
  med: [],
  ignoreAsPath: false,
  confedAsPath: false,
  compareRouterId: false,
  multipathAnyType: false,
  bandwidth: '',
  requiresPolicy: false,
  networkImportCheck: false,
  suppressFibPending: false,
  rejectAsSets: false,
  noSuppressDuplicates: false,
  allowMartianNexthop: false,
  noConnectedCheck: false,
  labeledUnicast: '',
  shutdown: false,
  gracefulShutdown: false,
  fastConvergence: false,
  noFastFailover: false,
  noHardReset: false,
  noAutoRa: false,
  asNotation: '',
  inputQueue: '',
  outputQueue: '',
  clusterId: '',
  noClientReflection: false,
  reflectorOutboundPolicy: false,
  confederationId: '',
  confederationPeers: [],
  dampeningHalfLife: '',
  dampeningReuse: '',
  dampeningSuppress: '',
  dampeningMaximum: '',
  distances: blankDistances(),
  ipv4: blankFamily(),
  ipv6: blankFamily(),
  ipv4Multicast: blankDistances(),
  ipv6Multicast: blankDistances(),
  labeledPathsExternal: '',
  labeledPathsInternal: '',
  mplsInterfaces: [],
  flowspecIpv4: [],
  flowspecIpv6: [],
  listenLimit: '',
  listenRanges: [],
  bmpBuffer: '',
  bmpTargets: [],
})

// --- lists ------------------------------------------------------------------------

type List<E extends object, K extends keyof E> = Pick<EntryOpsOptions<E, K>, 'id' | 'blank' | 'fields' | 'nodes'>

const PREFIXES: List<PrefixDistance, 'prefix'> = { id: 'prefix', blank: { distance: '' }, fields: { distance: ['distance'] } }

const RANGES: List<ListenRange, 'prefix'> = { id: 'prefix', blank: { peerGroup: '' }, fields: { peerGroup: ['peer-group'] } }

const MPLS_INTERFACES: List<MplsInterface, 'name'> = {
  id: 'name',
  blank: { forwarding: false, multiDomain: false },
  fields: { forwarding: ['mpls', 'forwarding'], multiDomain: ['mpls', 'l3vpn-multi-domain-switching'] },
  nodes: [['mpls']],
}

const BLANK_TARGET: Omit<BmpTarget, 'name'> = {
  address: '',
  port: '',
  sourceInterface: '',
  minRetry: '',
  maxRetry: '',
  mirror: false,
  ipv4Before: false,
  ipv4After: false,
  ipv4Table: false,
  ipv6Before: false,
  ipv6After: false,
  ipv6Table: false,
}

export const blankBmpTarget = (): BmpTarget => ({ name: '', ...BLANK_TARGET })

const TARGETS: List<BmpTarget, 'name'> = {
  id: 'name',
  blank: BLANK_TARGET,
  fields: {
    address: ['address'],
    port: ['port'],
    sourceInterface: ['source-interface'],
    minRetry: ['min-retry'],
    maxRetry: ['max-retry'],
    mirror: ['mirror'],
    ipv4Before: ['monitor', 'ipv4-unicast', 'pre-policy'],
    ipv4After: ['monitor', 'ipv4-unicast', 'post-policy'],
    ipv4Table: ['monitor', 'ipv4-unicast', 'local-rib'],
    ipv6Before: ['monitor', 'ipv6-unicast', 'pre-policy'],
    ipv6After: ['monitor', 'ipv6-unicast', 'post-policy'],
    ipv6Table: ['monitor', 'ipv6-unicast', 'local-rib'],
  },
  nodes: [['monitor'], ['monitor', 'ipv4-unicast'], ['monitor', 'ipv6-unicast']],
}

// --- distances ----------------------------------------------------------------------

type Triple = Omit<BgpDistances, 'prefixes'>

const TRIPLE_PATHS: FieldPaths<Triple> = { external: ['external'], internal: ['internal'], local: ['local'] }

type PathFields = Pick<BgpFamilySettings, 'pathsExternal' | 'pathsInternal'>

const PATHS_PATHS: FieldPaths<PathFields> = {
  pathsExternal: ['maximum-paths', 'ebgp'],
  pathsInternal: ['maximum-paths', 'ibgp'],
}

export const hasDistances = ({ external, internal, local, prefixes }: BgpDistances) =>
  prefixes.length > 0 || [external, internal, local].some((value) => value.trim() !== '')

const prefixDistanceOps = (path: string[], before: PrefixDistance[], after: PrefixDistance[]) =>
  entryOps<PrefixDistance, 'prefix'>({ path, before, after, ...PREFIXES })

function parseDistances(node: unknown): BgpDistances {
  return {
    ...readFields<Triple>(node, blankDistances(), TRIPLE_PATHS),
    prefixes: readEntries(child(node, 'prefix'), PREFIXES),
  }
}

/** `path` is the `distance` node of an address family. */
function distanceOps(path: string[], before: BgpDistances, after: BgpDistances): ConfigOp[] {
  // VyOS wants all three distances as long as there is the node.
  if (!hasDistances(after)) return hasDistances(before) ? [{ op: 'delete', path }] : []
  return [
    ...fieldOps<Triple>(path, before, after, TRIPLE_PATHS),
    ...prefixDistanceOps([...path, 'prefix'], before.prefixes, after.prefixes),
  ]
}

// --- all ----------------------------------------------------------------------------

export function parseBgpSettings(protocols: unknown): BgpSettings {
  const bgp = child(protocols, 'bgp')
  const at = (...path: string[]) => path.reduce(child, bgp)
  const family = (node: string): BgpFamilySettings => ({
    ...readFields<PathFields>(at('address-family', node), blankFamily(), PATHS_PATHS),
    ...parseDistances(at('address-family', node, 'distance')),
  })
  return {
    ...blankBgpSettings(),
    ...readFields<Fields>(bgp, blankBgpSettings(), PATHS),
    distances: {
      ...readFields<Triple>(at('parameters', 'distance', 'global'), blankDistances(), TRIPLE_PATHS),
      prefixes: readEntries(at('parameters', 'distance', 'prefix'), PREFIXES),
    },
    ipv4: family('ipv4-unicast'),
    ipv6: family('ipv6-unicast'),
    ipv4Multicast: parseDistances(at('address-family', 'ipv4-multicast', 'distance')),
    ipv6Multicast: parseDistances(at('address-family', 'ipv6-multicast', 'distance')),
    mplsInterfaces: readEntries(at('interface'), MPLS_INTERFACES),
    listenRanges: readEntries(at('listen', 'range'), RANGES),
    bmpTargets: readEntries(at('bmp', 'target'), TARGETS),
  }
}

export function bgpSettingsToOps(root: string[], before: BgpSettings, values: BgpSettings): ConfigOp[] {
  const after = values.gracefulRestart ? values : { ...values, stalepathTime: '' }
  // Even an empty node needs a routing service that was started with BMP.
  const usesBmp = (settings: BgpSettings) => settings.bmpBuffer.trim() !== '' || settings.bmpTargets.length > 0
  const isBmpGone = usesBmp(before) && !usesBmp(after)
  const old = isBmpGone ? { ...before, bmpBuffer: '', bmpTargets: [] } : before

  return [
    ...fieldOps<Fields>(bgpPath(root), old, after, PATHS, [...NODES, ['parameters', 'graceful-restart']]),
    ...fieldOps<Triple>(
      bgpPath(root, 'parameters', 'distance', 'global'),
      old.distances,
      after.distances,
      TRIPLE_PATHS,
      [[]],
    ),
    ...prefixDistanceOps(
      bgpPath(root, 'parameters', 'distance', 'prefix'),
      old.distances.prefixes,
      after.distances.prefixes,
    ),
    ...BGP_FAMILIES.flatMap((family) => {
      const path = bgpFamilyPath(root, family)
      return [
        ...fieldOps<PathFields>(path, old[family.key], after[family.key], PATHS_PATHS, [['maximum-paths']]),
        ...distanceOps([...path, 'distance'], old[family.key], after[family.key]),
      ]
    }),
    ...MULTICAST.flatMap((family) =>
      distanceOps([...bgpFamilyPath(root, family), 'distance'], old[family.key], after[family.key]),
    ),
    ...entryOps<MplsInterface, 'name'>({
      path: bgpPath(root, 'interface'),
      before: old.mplsInterfaces,
      after: after.mplsInterfaces,
      ...MPLS_INTERFACES,
    }),
    ...entryOps<ListenRange, 'prefix'>({
      path: bgpPath(root, 'listen', 'range'),
      before: old.listenRanges,
      after: after.listenRanges,
      ...RANGES,
    }),
    ...entryOps<BmpTarget, 'name'>({
      path: bgpPath(root, 'bmp', 'target'),
      before: old.bmpTargets,
      after: after.bmpTargets,
      ...TARGETS,
    }),
    ...(isBmpGone ? [{ op: 'delete', path: bgpPath(root, 'bmp') } satisfies ConfigOp] : []),
  ]
}

/** A change of these ends all sessions, which then start anew. */
const RESTARTING: (keyof BgpSettings)[] = [
  'systemAs',
  'routerId',
  'gracefulRestart',
  'suppressFibPending',
  'rejectAsSets',
  'asNotation',
  'confederationId',
  'shutdown',
]

export const restartsAllSessions = (before: BgpSettings, after: BgpSettings) =>
  before.systemAs !== '' && RESTARTING.some((key) => before[key] !== after[key])

/** The neighbors whose sessions a change restarts if it doesn't restart all,
 * such as "in your own AS". */
export function restartedNeighbors(before: BgpSettings, after: BgpSettings): string[] {
  if (before.systemAs === '') return []
  const [old, now] = [before.confederationPeers, after.confederationPeers]
  const arePeersChanged = old.length !== now.length || old.some((as) => !now.includes(as))
  // VyOS takes the whole list back and sets it anew, also what stays in it.
  const ases = before.confederationId && arePeersChanged ? [...new Set([...old, ...now])] : []
  return [
    ...(before.clusterId === after.clusterId ? [] : ['in your own AS']),
    ...(ases.length > 0 ? [`in AS ${ases.join(', ')}`] : []),
  ]
}

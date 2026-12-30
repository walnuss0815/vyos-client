import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, childEntries, isRecord } from './configTree'
import { ipAddressError, numberError, quotesError } from './fieldChecks'
import type { BgpNeighborState, ConfigOp } from './vyosApi'

/** Where the routing protocols of the router itself are. Those of a VRF are at
 * `vrf name <name> protocols`, with the same options. */
export const ROUTER_PROTOCOLS = ['protocols']

/** A path below BGP. `root` is where its routing protocols are. */
export const bgpPath = (root: string[], ...rest: string[]) => [...root, 'bgp', ...rest]

/** The VRF whose BGP this is, or '' for that of the router itself. */
export const vrfOf = (root: string[]) => (root[0] === 'vrf' ? root[2] : '')

/** What to add to the name of something in BGP: " in VRF red", or nothing for
 * the router itself. */
export const inVrf = (root: string[]) => (vrfOf(root) ? ` in VRF ${vrfOf(root)}` : '')

const MAX_AS = 4294967294

export const asNumberError = (input: string) => numberError(input, 1, MAX_AS)

export function remoteAsError(input: string): string | undefined {
  const value = input.trim()
  if (['', 'external', 'internal', 'auto'].includes(value) || !asNumberError(value)) return
  return `Enter a number from 1 to ${MAX_AS}, external, internal or auto.`
}

/** VyOS accepts 1 and 2, but its routing service doesn't. */
export function holdTimeError(input: string): string | undefined {
  return ['1', '2'].includes(input.trim()) ? 'Enter 0, or at least 3.' : numberError(input, 0, 65535)
}

/** An interface that a neighbor is connected to. Which ones exist is only known
 * on the router. */
export function neighborNameError(input: string): string | undefined {
  const name = input.trim()
  if (!name || !ipAddressError(name) || (/^[a-z][\w-]*(\.\d+){0,2}$/i.test(name) && name.length <= 15)) return
  return 'Enter an address without a prefix length, or an interface like eth0.'
}

export function peerPasswordError(password: string): string | undefined {
  if (/\s/.test(password)) return "Can't contain spaces."
  // VyOS rejects it anywhere in the configuration of its routing service.
  return password.includes('!!') ? 'Can\'t contain "!!".' : quotesError(password)
}

/** The routing service only gets both times together. */
export function timesHint(keepalive: string, holdtime: string): string | undefined {
  if (!keepalive.trim() === !holdtime.trim()) return
  return 'The keepalive interval and the hold time have no effect without each other.'
}

export interface Bgp {
  enabled: boolean
  systemAs: string
  requiresPolicy: boolean
  deterministicMed: boolean
}

/** What the forms of BGP need to know about its settings. */
export function parseBgp(protocols: unknown): Bgp {
  const bgp = child(protocols, 'bgp')
  const blank = { systemAs: '', requiresPolicy: false, deterministicMed: false }
  return {
    ...readFields(bgp, blank, {
      systemAs: ['system-as'],
      requiresPolicy: ['parameters', 'ebgp-requires-policy'],
      deterministicMed: ['parameters', 'deterministic-med'],
    }),
    enabled: bgp !== undefined,
  }
}

// --- address families -------------------------------------------------------

export const BGP_FAMILIES = [
  { key: 'ipv4', label: 'IPv4', node: 'ipv4-unicast', isIpv6: false },
  { key: 'ipv6', label: 'IPv6', node: 'ipv6-unicast', isIpv6: true },
] as const

export type BgpFamilyInfo = (typeof BGP_FAMILIES)[number]
export type BgpFamily = BgpFamilyInfo['key']

export const familyOf = (prefix: string): BgpFamilyInfo => BGP_FAMILIES[prefix.includes(':') ? 1 : 0]

const RARE_KEYS = [
  'ipv4Labeled',
  'ipv6Labeled',
  'ipv4Vpn',
  'ipv6Vpn',
  'evpn',
  'ipv4Flowspec',
  'ipv6Flowspec',
  'ipv4Multicast',
  'ipv6Multicast',
  'linkState',
] as const

/** An address family that a neighbor can exchange, also the rare ones. */
export type BgpPeerFamilyKey = BgpFamily | (typeof RARE_KEYS)[number]

export interface BgpPeerFamilyInfo {
  key: BgpPeerFamilyKey
  /** Such as "IPv4 VPN", followed by "routes". */
  label: string
  node: string
  isIpv6: boolean
  /** The name in the live state. */
  live: string
  /** What it is for, and what else it needs. Not for IPv4 and IPv6. */
  about?: string
  /** Where to set up what it needs. */
  links?: { to: string; label: string }[]
  /** Whether a VRF or a peer group can have it. */
  inVrf: boolean
  inGroup: boolean
  /** The options that VyOS has for it, if not all. */
  only?: readonly (keyof BgpPeerFamily)[]
  /** The options that it lacks. */
  without: readonly (keyof BgpPeerFamily)[]
}

const ORF = ['orfSend', 'orfReceive'] as const
const EVPN_OPTIONS = [
  'routeMapIn',
  'routeMapOut',
  'softReconfiguration',
  'nexthopSelf',
  'nexthopSelfForce',
  'unchanged',
  'unchangedAsPath',
  'unchangedMed',
  'unchangedNextHop',
  'allowOwnAs',
  'allowOwnAsNumber',
  'routeReflectorClient',
  'routeServerClient',
] as const
const FLOWSPEC_OPTIONS = [
  'routeMapIn',
  'routeMapOut',
  'prefixListIn',
  'prefixListOut',
  'asPathListIn',
  'asPathListOut',
  'softReconfiguration',
  'routeReflectorClient',
  'routeServerClient',
] as const

/** The families that come in one kind for IPv4 and one for IPv6. */
function bothKinds({
  kind,
  without = [],
  withoutIpv6 = without,
  ...info
}: Omit<BgpPeerFamilyInfo, 'key' | 'isIpv6' | 'without'> & {
  kind: 'Labeled' | 'Vpn' | 'Flowspec' | 'Multicast'
  without?: BgpPeerFamilyInfo['without']
  withoutIpv6?: BgpPeerFamilyInfo['without']
}): BgpPeerFamilyInfo[] {
  return BGP_FAMILIES.map(({ key, label, isIpv6 }) => ({
    ...info,
    key: `${key}${kind}`,
    label: `${label} ${info.label}`,
    node: `${key}-${info.node}`,
    live: key + info.live,
    isIpv6,
    without: isIpv6 ? withoutIpv6 : ['nexthopLocalUnchanged', ...without],
  }))
}

/** The rare families, the more common ones first. */
export const RARE_BGP_FAMILIES: BgpPeerFamilyInfo[] = [
  {
    key: 'evpn',
    label: 'EVPN',
    node: 'l2vpn-evpn',
    isIpv6: false,
    live: 'l2VpnEvpn',
    about:
      'Connects networks in several places as if they were on one switch, over VXLAN. It needs a VXLAN interface in a bridge, and EVPN switched on under Networks.',
    links: [
      { to: '/interfaces/more/vxlan', label: 'VXLAN' },
      { to: '/protocols/bgp/networks', label: 'Networks' },
    ],
    inVrf: true,
    inGroup: true,
    only: EVPN_OPTIONS,
    without: [],
  },
  ...bothKinds({
    kind: 'Vpn',
    label: 'VPN',
    node: 'vpn',
    live: 'Vpn',
    about:
      'Carries the separate networks of customers through the network of a provider. It needs MPLS or SRv6 between the routers, and a VRF for each customer whose Networks page says what it exchanges with VPNs.',
    links: [
      { to: '/protocols/more/mpls', label: 'MPLS' },
      { to: '/protocols/more/segment-routing', label: 'Segment routing' },
      { to: '/protocols/bgp/networks', label: 'Networks' },
    ],
    inVrf: false,
    inGroup: true,
    without: [...ORF, 'defaultOriginate', 'defaultOriginateRouteMap'],
  }),
  ...bothKinds({
    kind: 'Labeled',
    label: 'labeled',
    node: 'labeled-unicast',
    live: 'LabeledUnicast',
    about:
      'The normal routes together with MPLS labels, for the networks of providers. The neighbor gets the same networks and redistributed routes as without labels. It needs MPLS on the interfaces.',
    links: [
      { to: '/protocols/more/mpls', label: 'MPLS' },
      { to: '/protocols/bgp/settings', label: 'Settings' },
    ],
    inVrf: false,
    inGroup: true,
  }),
  ...bothKinds({
    kind: 'Flowspec',
    label: 'flowspec',
    node: 'flowspec',
    live: 'Flowspec',
    about:
      'Firewall rules sent by BGP, for example to stop an attack at all routers at once. This router can receive and pass them on, but not create any. In our tests, VyOS did not apply them itself: check it with "show bgp ipv4 flowspec detail".',
    inVrf: false,
    inGroup: false,
    only: FLOWSPEC_OPTIONS,
  }),
  ...bothKinds({
    kind: 'Multicast',
    label: 'multicast',
    node: 'multicast',
    live: 'Multicast',
    about:
      'Routes that are only used to find the source of multicast, if that should take another way than other traffic.',
    inVrf: true,
    inGroup: false,
    withoutIpv6: ORF,
  }),
  {
    key: 'linkState',
    label: 'Link-state',
    node: 'link-state',
    isIpv6: false,
    live: 'linkState',
    about:
      'Tells a controller how the routers of the network are connected.',
    inVrf: false,
    inGroup: true,
    only: [],
    without: [],
  },
]

/** All families of a neighbor. */
export const PEER_FAMILIES: BgpPeerFamilyInfo[] = [
  ...BGP_FAMILIES.map((family) => ({
    ...family,
    live: `${family.key}Unicast`,
    inVrf: true,
    inGroup: true,
    without: family.isIpv6 ? [] : (['nexthopLocalUnchanged'] as const),
  })),
  ...RARE_BGP_FAMILIES,
]

export const familyHas = ({ only, without }: BgpPeerFamilyInfo, option: keyof BgpPeerFamily) =>
  !without.includes(option) && (!only || only.includes(option))

const LIVE_LABELS: Record<string, string> = Object.fromEntries(PEER_FAMILIES.map(({ live, label }) => [live, label]))

type PeerFamilies = Record<BgpPeerFamilyKey, BgpPeerFamily>

// --- neighbors and peer groups ----------------------------------------------

export type BgpPeerKind = 'neighbor' | 'peer-group'

/** The routes of one address family. Without its node, none are exchanged,
 * and with an empty one they are. */
export interface BgpPeerFamily {
  active: boolean
  routeMapIn: string
  routeMapOut: string
  prefixListIn: string
  prefixListOut: string
  asPathListIn: string
  asPathListOut: string
  accessListIn: string
  accessListOut: string
  unsuppressMap: string
  orfSend: boolean
  orfReceive: boolean
  softReconfiguration: boolean
  nexthopSelf: boolean
  nexthopSelfForce: boolean
  /** Only for IPv6. */
  nexthopLocalUnchanged: boolean
  /** All three attributes if none of the next ones is chosen. */
  unchanged: boolean
  unchangedAsPath: boolean
  unchangedMed: boolean
  unchangedNextHop: boolean
  asOverride: boolean
  allowOwnAs: boolean
  allowOwnAsNumber: string
  removePrivateAs: boolean
  removePrivateAsAll: boolean
  maximumPrefix: string
  maximumPrefixOut: string
  weight: string
  defaultOriginate: boolean
  defaultOriginateRouteMap: string
  advertiseMap: string
  existMap: string
  nonExistMap: string
  noStandardCommunities: boolean
  noExtendedCommunities: boolean
  routeReflectorClient: boolean
  routeServerClient: boolean
  addpathAll: boolean
  addpathPerAs: boolean
}

const FAMILY_PATHS: FieldPaths<BgpPeerFamily> = {
  active: [],
  routeMapIn: ['route-map', 'import'],
  routeMapOut: ['route-map', 'export'],
  prefixListIn: ['prefix-list', 'import'],
  prefixListOut: ['prefix-list', 'export'],
  asPathListIn: ['filter-list', 'import'],
  asPathListOut: ['filter-list', 'export'],
  accessListIn: ['distribute-list', 'import'],
  accessListOut: ['distribute-list', 'export'],
  unsuppressMap: ['unsuppress-map'],
  orfSend: ['capability', 'orf', 'prefix-list', 'send'],
  orfReceive: ['capability', 'orf', 'prefix-list', 'receive'],
  softReconfiguration: ['soft-reconfiguration', 'inbound'],
  nexthopSelf: ['nexthop-self'],
  nexthopSelfForce: ['nexthop-self', 'force'],
  nexthopLocalUnchanged: ['nexthop-local', 'unchanged'],
  unchanged: ['attribute-unchanged'],
  unchangedAsPath: ['attribute-unchanged', 'as-path'],
  unchangedMed: ['attribute-unchanged', 'med'],
  unchangedNextHop: ['attribute-unchanged', 'next-hop'],
  asOverride: ['as-override'],
  allowOwnAs: ['allowas-in'],
  allowOwnAsNumber: ['allowas-in', 'number'],
  removePrivateAs: ['remove-private-as'],
  removePrivateAsAll: ['remove-private-as', 'all'],
  maximumPrefix: ['maximum-prefix'],
  maximumPrefixOut: ['maximum-prefix-out'],
  weight: ['weight'],
  defaultOriginate: ['default-originate'],
  defaultOriginateRouteMap: ['default-originate', 'route-map'],
  advertiseMap: ['conditionally-advertise', 'advertise-map'],
  existMap: ['conditionally-advertise', 'exist-map'],
  nonExistMap: ['conditionally-advertise', 'non-exist-map'],
  noStandardCommunities: ['disable-send-community', 'standard'],
  noExtendedCommunities: ['disable-send-community', 'extended'],
  routeReflectorClient: ['route-reflector-client'],
  routeServerClient: ['route-server-client'],
  addpathAll: ['addpath-tx-all'],
  addpathPerAs: ['addpath-tx-per-as'],
}

export const blankBgpPeerFamily = (): BgpPeerFamily => ({
  active: false,
  routeMapIn: '',
  routeMapOut: '',
  prefixListIn: '',
  prefixListOut: '',
  asPathListIn: '',
  asPathListOut: '',
  accessListIn: '',
  accessListOut: '',
  unsuppressMap: '',
  orfSend: false,
  orfReceive: false,
  softReconfiguration: false,
  nexthopSelf: false,
  nexthopSelfForce: false,
  nexthopLocalUnchanged: false,
  unchanged: false,
  unchangedAsPath: false,
  unchangedMed: false,
  unchangedNextHop: false,
  asOverride: false,
  allowOwnAs: false,
  allowOwnAsNumber: '',
  removePrivateAs: false,
  removePrivateAsAll: false,
  maximumPrefix: '',
  maximumPrefixOut: '',
  weight: '',
  defaultOriginate: false,
  defaultOriginateRouteMap: '',
  advertiseMap: '',
  existMap: '',
  nonExistMap: '',
  noStandardCommunities: false,
  noExtendedCommunities: false,
  routeReflectorClient: false,
  routeServerClient: false,
  addpathAll: false,
  addpathPerAs: false,
})

/** Options with a node of their own that has further options. */
const FAMILY_NODES = [
  [],
  ...[
    'route-map',
    'prefix-list',
    'filter-list',
    'distribute-list',
    'capability',
    'soft-reconfiguration',
    'nexthop-self',
    'nexthop-local',
    'attribute-unchanged',
    'allowas-in',
    'remove-private-as',
    'default-originate',
    'conditionally-advertise',
    'disable-send-community',
  ].map((name) => [name]),
]

/** Without the options of what is switched off. */
function cleanFamily(family: BgpPeerFamily): BgpPeerFamily {
  if (!family.active) return blankBgpPeerFamily()
  return {
    ...family,
    ...(!family.nexthopSelf && { nexthopSelfForce: false }),
    ...(!family.unchanged && { unchangedAsPath: false, unchangedMed: false, unchangedNextHop: false }),
    ...(!family.allowOwnAs && { allowOwnAsNumber: '' }),
    ...(!family.removePrivateAs && { removePrivateAsAll: false }),
    ...(!family.defaultOriginate && { defaultOriginateRouteMap: '' }),
  }
}

/** The options that have a path of their own below the neighbor. */
interface PeerFields {
  description: string
  password: Secret
  shutdown: boolean
  passive: boolean
  updateSource: string
  /** Only for neighbors with an address. */
  sourceInterface: string
  port: string
  ebgpMultihop: string
  ttlSecurity: string
  disableConnectedCheck: boolean
  /** Only neighbors have timers. */
  keepalive: string
  holdtime: string
  connectTimer: string
  advertisementInterval: string
  bfd: boolean
  bfdProfile: string
  bfdControlPlane: boolean
  bfdStrict: boolean
  bfdStrictHoldTime: string
  gracefulRestart: string
  /** Only for neighbors. */
  enforceFirstAs: boolean
  solo: boolean
  capabilityDynamic: boolean
  capabilityExtendedNexthop: boolean
  capabilitySoftwareVersion: boolean
  overrideCapability: boolean
  /** Only for neighbors. */
  strictCapabilityMatch: boolean
  disableCapabilityNegotiation: boolean
  discardAttributes: string[]
  withdrawAttribute: string
}

interface LinkFields {
  remoteAs: string
  /** Only neighbors can have one. */
  peerGroup: string
}

export interface BgpPeerValues extends PeerFields, LinkFields, PeerFamilies {
  /** Only for neighbors on an interface. */
  v6only: boolean
  localAs: string
  /** The options below `local-as`, such as "no-prepend replace-as". */
  localAsMode: string
  localRole: string
  localRoleStrict: boolean
}

export interface BgpPeer extends BgpPeerValues {
  /** The address or interface of a neighbor, or the name of a group. */
  name: string
  hasPassword: boolean
  /** Where the remote AS and the peer group are, see linkPath. */
  link: string[]
}

const PEER_PATHS: FieldPaths<PeerFields> = {
  description: ['description'],
  password: ['password'],
  shutdown: ['shutdown'],
  passive: ['passive'],
  updateSource: ['update-source'],
  sourceInterface: ['interface', 'source-interface'],
  port: ['port'],
  ebgpMultihop: ['ebgp-multihop'],
  ttlSecurity: ['ttl-security', 'hops'],
  disableConnectedCheck: ['disable-connected-check'],
  keepalive: ['timers', 'keepalive'],
  holdtime: ['timers', 'holdtime'],
  connectTimer: ['timers', 'connect'],
  advertisementInterval: ['advertisement-interval'],
  bfd: ['bfd'],
  bfdProfile: ['bfd', 'profile'],
  bfdControlPlane: ['bfd', 'check-control-plane-failure'],
  bfdStrict: ['bfd', 'strict'],
  bfdStrictHoldTime: ['bfd', 'strict', 'hold-time'],
  gracefulRestart: ['graceful-restart'],
  enforceFirstAs: ['enforce-first-as'],
  solo: ['solo'],
  capabilityDynamic: ['capability', 'dynamic'],
  capabilityExtendedNexthop: ['capability', 'extended-nexthop'],
  capabilitySoftwareVersion: ['capability', 'software-version'],
  overrideCapability: ['override-capability'],
  strictCapabilityMatch: ['strict-capability-match'],
  disableCapabilityNegotiation: ['disable-capability-negotiation'],
  discardAttributes: ['path-attribute', 'discard'],
  withdrawAttribute: ['path-attribute', 'treat-as-withdraw'],
}

const PEER_NODES = [['bfd'], ['bfd', 'strict'], ['ttl-security'], ['timers'], ['capability'], ['path-attribute']]

const LINK_PATHS: FieldPaths<LinkFields> = { remoteAs: ['remote-as'], peerGroup: ['peer-group'] }

const familiesFrom = (read: (family: BgpPeerFamilyInfo) => BgpPeerFamily) =>
  Object.fromEntries(PEER_FAMILIES.map((family) => [family.key, read(family)])) as PeerFamilies

export const blankBgpPeer = (): BgpPeerValues => ({
  remoteAs: '',
  peerGroup: '',
  v6only: false,
  description: '',
  password: undefined,
  shutdown: false,
  passive: false,
  updateSource: '',
  sourceInterface: '',
  port: '',
  ebgpMultihop: '',
  ttlSecurity: '',
  disableConnectedCheck: false,
  keepalive: '',
  holdtime: '',
  connectTimer: '',
  advertisementInterval: '',
  bfd: false,
  bfdProfile: '',
  bfdControlPlane: false,
  bfdStrict: false,
  bfdStrictHoldTime: '',
  gracefulRestart: '',
  enforceFirstAs: false,
  solo: false,
  capabilityDynamic: false,
  capabilityExtendedNexthop: false,
  capabilitySoftwareVersion: false,
  overrideCapability: false,
  strictCapabilityMatch: false,
  disableCapabilityNegotiation: false,
  discardAttributes: [],
  withdrawAttribute: '',
  localAs: '',
  localAsMode: '',
  localRole: '',
  localRoleStrict: false,
  ...familiesFrom(blankBgpPeerFamily),
})

export const bgpPeerPath = (root: string[], kind: BgpPeerKind, name: string) => bgpPath(root, kind, name)

/** Where the options of an address family are, or one of them. `peer` is the
 * path of the neighbor or peer group. */
export const bgpPeerFamilyPath = (peer: string[], { node }: { node: string }, key: keyof BgpPeerFamily = 'active') => [
  ...peer,
  'address-family',
  node,
  ...FAMILY_PATHS[key],
]

/** Whether the neighbor is given by the interface it is connected to. */
export const isInterfaceNeighbor = (kind: BgpPeerKind, name: string) =>
  kind === 'neighbor' && name.trim() !== '' && !!ipAddressError(name.trim())

/** VyOS only accepts the remote AS and the group of a neighbor on an
 * interface below `interface`. */
function linkPath(kind: BgpPeerKind, name: string, v6only: boolean): string[] {
  if (!isInterfaceNeighbor(kind, name)) return []
  return v6only ? ['interface', 'v6only'] : ['interface']
}

const isUsed = (node: unknown) => isRecord(node) && Object.keys(node).length > 0

const firstName = (node: unknown) => (isRecord(node) ? (Object.keys(node)[0] ?? '') : '')

function parseLocalAsMode(options: unknown): string {
  const noPrepend = child(options, 'no-prepend')
  if (noPrepend === undefined) return ''
  return child(noPrepend, 'replace-as') === undefined ? 'no-prepend' : 'no-prepend replace-as'
}

export function parseBgpPeers(protocols: unknown, kind: BgpPeerKind): BgpPeer[] {
  return childEntries(child(protocols, 'bgp'), kind).map(([name, node]) => {
    const v6only = isUsed(child(child(node, 'interface'), 'v6only'))
    const link = linkPath(kind, name, v6only)
    const localAs = firstName(child(node, 'local-as'))
    const localRole = firstName(child(node, 'local-role'))
    const families = child(node, 'address-family')
    return {
      ...blankBgpPeer(),
      ...readFields<PeerFields>(node, blankBgpPeer(), PEER_PATHS),
      ...readFields<LinkFields>(link.reduce(child, node), { remoteAs: '', peerGroup: '' }, LINK_PATHS),
      v6only,
      localAs,
      localAsMode: parseLocalAsMode(['local-as', localAs].reduce(child, node)),
      localRole,
      localRoleStrict: ['local-role', localRole, 'strict'].reduce(child, node) !== undefined,
      ...familiesFrom((family) => readFields(child(families, family.node), blankBgpPeerFamily(), FAMILY_PATHS)),
      name,
      hasPassword: child(node, 'password') !== undefined,
      link,
    }
  })
}

/** For a list that VyOS allows only one name in, with options below it such as
 * "no-prepend replace-as". */
function nameOps(path: string[], before: [name: string, options: string], after: [name: string, options: string]): ConfigOp[] {
  const [oldName, oldOptions] = before
  const [name, options] = after
  if (name === oldName && (!name || options === oldOptions)) return []
  const ops: ConfigOp[] = []
  if (oldName && name !== oldName) ops.push({ op: 'delete', path })
  if (name === oldName && oldOptions) ops.push({ op: 'delete', path: [...path, name, oldOptions.split(' ')[0]] })
  if (name && (options || name !== oldName)) {
    ops.push({ op: 'set', path: [...path, name, ...options.split(' ').filter(Boolean)] })
  }
  return ops
}

export function bgpPeerToOps(
  root: string[],
  kind: BgpPeerKind,
  name: string,
  before: BgpPeer | undefined,
  after: BgpPeerValues,
): ConfigOp[] {
  const base = bgpPeerPath(root, kind, name)
  const old = before ?? blankBgpPeer()
  const link = linkPath(kind, name, after.v6only)
  const hasMoved = before !== undefined && before.link.length !== link.length
  const linkOps = hasMoved
    ? [
        { op: 'delete', path: [...base, ...(before.v6only ? before.link : link.slice(0, 1))] } satisfies ConfigOp,
        ...fieldOps<LinkFields>([...base, ...link], blankBgpPeer(), after, LINK_PATHS),
      ]
    : fieldOps<LinkFields>([...base, ...link], old, after, LINK_PATHS)
  const values = {
    ...after,
    ...(!after.bfd && { bfdProfile: '', bfdControlPlane: false }),
    ...(!(after.bfd && after.bfdStrict) && { bfdStrict: false, bfdStrictHoldTime: '' }),
  }

  const ops = [
    ...linkOps,
    ...fieldOps<PeerFields>(base, old, values, PEER_PATHS, [
      ...PEER_NODES,
      // An empty one still excludes the multihop TTL.
      ...(link.length === 0 ? [['interface']] : []),
    ]),
    ...nameOps([...base, 'local-as'], [old.localAs, old.localAsMode], [after.localAs.trim(), after.localAsMode]),
    ...nameOps(
      [...base, 'local-role'],
      [old.localRole, old.localRoleStrict ? 'strict' : ''],
      [after.localRole, after.localRoleStrict ? 'strict' : ''],
    ),
    ...PEER_FAMILIES.flatMap((family) =>
      fieldOps(
        bgpPeerFamilyPath(base, family),
        old[family.key],
        cleanFamily(after[family.key]),
        FAMILY_PATHS,
        FAMILY_NODES,
      ),
    ),
  ]
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}

// --- what the settings of a neighbor mean -------------------------------------

/** Whether a neighbor is in the own AS. Undefined if only the neighbor knows. */
export function isInternalAs(remoteAs: string, systemAs: string): boolean | undefined {
  const value = remoteAs.trim()
  if (value === '' || value === 'auto') return
  return value === 'internal' || value === systemAs.trim()
}

/** Whether VyOS accepts it as a route reflector client. It rejects auto, and
 * looks for an empty one elsewhere. */
export const canBeReflectorClient = (remoteAs: string, systemAs: string) =>
  remoteAs.trim() === '' || isInternalAs(remoteAs, systemAs) === true

type FamilyFilters = Pick<
  BgpPeerFamily,
  'active' | 'routeMapIn' | 'routeMapOut' | 'prefixListIn' | 'prefixListOut' | 'asPathListIn' | 'asPathListOut' | 'accessListIn' | 'accessListOut' | 'unsuppressMap'
>

const FILTERS_IN = ['routeMapIn', 'prefixListIn', 'asPathListIn', 'accessListIn'] as const
const FILTERS_OUT = ['routeMapOut', 'prefixListOut', 'asPathListOut', 'accessListOut', 'unsuppressMap'] as const

/** The names of the filters of a family, of the neighbor itself or else of
 * its group, as FRR uses them. */
export function filtersOf(own: FamilyFilters, group?: FamilyFilters) {
  const names = (keys: readonly (keyof Omit<FamilyFilters, 'active'>)[]) =>
    keys.map((key) => own[key].trim() || group?.[key] || '').filter(Boolean)
  return { in: names(FILTERS_IN), out: names(FILTERS_OUT) }
}

/** The normal routes, with or without labels. */
const ROUTE_FAMILIES = PEER_FAMILIES.filter(({ node }) => node.endsWith('unicast'))

/** The families that have no filter in one direction or both. If the settings
 * require one, that matters for all families, otherwise for the normal routes. */
export function unfilteredFamilies(peer: PeerFamilies, group: PeerFamilies | undefined, requiresPolicy: boolean) {
  const families = requiresPolicy ? PEER_FAMILIES.filter((family) => familyHas(family, 'routeMapIn')) : ROUTE_FAMILIES
  return families.flatMap(({ key, label }) => {
    if (!peer[key].active && !group?.[key].active) return []
    const filters = filtersOf(peer[key], group?.[key])
    const missingIn = filters.in.length === 0
    const missingOut = filters.out.length === 0
    return missingIn || missingOut ? [{ label, in: missingIn, out: missingOut }] : []
  })
}

/** A change of these ends the session, which then starts anew. */
const RESTARTING: (keyof BgpPeerValues)[] = [
  'remoteAs',
  'peerGroup',
  'v6only',
  'password',
  'passive',
  'updateSource',
  'sourceInterface',
  'port',
  'ebgpMultihop',
  'ttlSecurity',
  'disableConnectedCheck',
  'gracefulRestart',
  'capabilityExtendedNexthop',
  'localAs',
  'localAsMode',
]
const RESTARTING_IN_FAMILY: (keyof BgpPeerFamily)[] = [
  'active',
  'orfSend',
  'orfReceive',
  'routeReflectorClient',
  'routeServerClient',
  'addpathAll',
  'addpathPerAs',
]

/** `group` is the peer group, whose routes the neighbor exchanges anyway. */
export function restartsSession(before: BgpPeerValues, after: BgpPeerValues, group?: BgpPeerValues): boolean {
  return (
    RESTARTING.some((key) => (before[key] ?? '') !== (after[key] ?? '')) ||
    PEER_FAMILIES.some(({ key: family }) =>
      RESTARTING_IN_FAMILY.some(
        (key) => before[family][key] !== after[family][key] && !(key === 'active' && group?.[family].active),
      ),
    )
  )
}

/** Whether there is no session, because of the neighbor itself or its group. */
export const isShutDown = (peer: Pick<BgpPeerValues, 'shutdown'>, group?: Pick<BgpPeerValues, 'shutdown'>) =>
  peer.shutdown || !!group?.shutdown

/** `advice` is from useRoutesAdvice. */
export const sessionEnds = (advice: string) => `This ends the session, and its routes are gone${advice}`

/** The same routes with and without labels, which VyOS doesn't accept together. */
export const LABELED_COUNTERPART: Partial<Record<BgpPeerFamilyKey, BgpPeerFamilyKey>> = {
  ipv4: 'ipv4Labeled',
  ipv6: 'ipv6Labeled',
  ipv4Labeled: 'ipv4',
  ipv6Labeled: 'ipv6',
}

/** The live prefixes of a neighbor: "IPv4: 3 received, 14 sent". */
export function describePrefixes({ families }: BgpNeighborState): string {
  return families
    .map(({ name, received, sent }) => {
      const label = LIVE_LABELS[name] ?? name
      const count = (n: number, what: string) => `${n.toLocaleString('en')} ${what}`
      return `${label}: ${count(received, 'received')}${sent === undefined ? '' : `, ${count(sent, 'sent')}`}`
    })
    .join('; ')
}

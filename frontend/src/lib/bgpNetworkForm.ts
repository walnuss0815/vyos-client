import { BGP_FAMILIES, bgpPath, familyOf, vrfOf, type BgpFamily, type BgpFamilyInfo } from './bgpForm'
import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { ipv4Error } from './fieldChecks'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

/** What this router announces: networks, summaries and the routes it takes
 * over from elsewhere. */

export const bgpFamilyPath = (root: string[], family: { node: string }, ...rest: string[]) =>
  bgpPath(root, 'address-family', family.node, ...rest)

// --- networks -----------------------------------------------------------------

/** The kinds of routes that VyOS has a list of networks for. */
export const NETWORK_KINDS = ['unicast', 'labeled-unicast', 'vpn', 'multicast'] as const

export type BgpNetworkKind = (typeof NETWORK_KINDS)[number]

export const KIND_LABELS: Record<BgpNetworkKind, string> = {
  unicast: 'normal',
  'labeled-unicast': 'labeled',
  vpn: 'VPN',
  multicast: 'multicast',
}

/** The address family of a prefix, such as `ipv4-vpn`. */
const kindNode = (kind: BgpNetworkKind, prefix: string) => ({ node: `${familyOf(prefix).key}-${kind}` })

/** How messages name something with a prefix: "192.0.2.0/24 (VPN)". */
export const describePrefix = ({ prefix, kind }: { prefix: string; kind: BgpNetworkKind }) =>
  kind === 'unicast' ? prefix : `${prefix} (${KIND_LABELS[kind]})`

export interface BgpNetworkOptions {
  /** Not for VPNs. */
  routeMap: string
  /** Only for IPv4, but not for VPNs. */
  backdoor: boolean
  /** Only for normal and multicast IPv6. */
  pathLimit: string
  /** Only for VPNs, which need both. */
  rd: string
  label: string
}

export interface BgpNetwork extends BgpNetworkOptions {
  prefix: string
  kind: BgpNetworkKind
}

const NETWORK_PATHS: FieldPaths<BgpNetworkOptions> = {
  routeMap: ['route-map'],
  backdoor: ['backdoor'],
  pathLimit: ['path-limit'],
  rd: ['rd'],
  label: ['label'],
}

export const blankBgpNetwork = (): BgpNetworkOptions => ({ routeMap: '', backdoor: false, pathLimit: '', rd: '', label: '' })

export const bgpNetworkPath = (root: string[], { prefix, kind }: Pick<BgpNetwork, 'prefix' | 'kind'>) =>
  bgpFamilyPath(root, kindNode(kind, prefix), 'network', prefix)

/** A VRF only has some of the kinds. */
export const kindsIn = (root: string[]) =>
  NETWORK_KINDS.filter((kind) => !vrfOf(root) || kind === 'unicast' || kind === 'multicast')

/** Which options VyOS has for the prefix. The routing service rejects a
 * backdoor for labeled IPv6. */
export function networkOptions(kind: BgpNetworkKind, prefix: string) {
  const { isIpv6 } = familyOf(prefix)
  return {
    routeMap: kind !== 'vpn',
    backdoor: !isIpv6 && kind !== 'vpn',
    pathLimit: isIpv6 && (kind === 'unicast' || kind === 'multicast'),
    vpn: kind === 'vpn',
  }
}

// --- summaries ------------------------------------------------------------------

export interface BgpAggregateOptions {
  routeMap: string
  summaryOnly: boolean
  asSet: boolean
}

export interface BgpAggregate extends BgpAggregateOptions {
  prefix: string
  kind: BgpNetworkKind
}

/** The routing service rejects multicast IPv6. VyOS 2025.11 accepts it, but then
 * no other change of BGP until it is gone. */
export const aggregateKindError = (kind: BgpNetworkKind, prefix: string) =>
  kind === 'multicast' && familyOf(prefix).isIpv6 ? 'VyOS can only sum up multicast routes for IPv4.' : undefined

const AGGREGATE_PATHS: FieldPaths<BgpAggregateOptions> = {
  routeMap: ['route-map'],
  summaryOnly: ['summary-only'],
  asSet: ['as-set'],
}

export const blankBgpAggregate = (): BgpAggregateOptions => ({ routeMap: '', summaryOnly: false, asSet: false })

export const bgpAggregatePath = (root: string[], { prefix, kind }: Pick<BgpAggregate, 'prefix' | 'kind'>) =>
  bgpFamilyPath(root, kindNode(kind, prefix), 'aggregate-address', prefix)

// --- both -----------------------------------------------------------------------

function readPrefixes<V extends object>(protocols: unknown, list: string, blank: V, fields: FieldPaths<V>) {
  return NETWORK_KINDS.flatMap((kind) =>
    BGP_FAMILIES.flatMap(({ key }) =>
      childEntries(['bgp', 'address-family', `${key}-${kind}`].reduce(child, protocols), list)
        .map(([prefix, node]) => ({ ...readFields(node, blank, fields), prefix, kind }))
        .sort((a, b) => compareNames(a.prefix, b.prefix)),
    ),
  )
}

export const parseBgpNetworks = (protocols: unknown): BgpNetwork[] =>
  readPrefixes(protocols, 'network', blankBgpNetwork(), NETWORK_PATHS)

export const parseBgpAggregates = (protocols: unknown): BgpAggregate[] =>
  readPrefixes(protocols, 'aggregate-address', blankBgpAggregate(), AGGREGATE_PATHS)

/** Adds the networks, or changes the one that is `before`. */
export function bgpNetworksToOps(
  root: string[],
  before: BgpNetwork | undefined,
  kind: BgpNetworkKind,
  prefixes: string[],
  options: BgpNetworkOptions,
): ConfigOp[] {
  return prefixes.flatMap((prefix) => {
    const has = networkOptions(kind, prefix)
    const after = {
      routeMap: has.routeMap ? options.routeMap : '',
      backdoor: has.backdoor && options.backdoor,
      pathLimit: has.pathLimit ? options.pathLimit : '',
      rd: has.vpn ? options.rd : '',
      label: has.vpn ? options.label : '',
    }
    return prefixOps<BgpNetworkOptions>(bgpNetworkPath(root, { prefix, kind }), before, after, blankBgpNetwork(), NETWORK_PATHS)
  })
}

export const bgpAggregateToOps = (root: string[], before: BgpAggregate | undefined, after: BgpAggregate): ConfigOp[] =>
  prefixOps<BgpAggregateOptions>(
    bgpAggregatePath(root, { ...after, prefix: after.prefix.trim() }),
    before,
    after,
    blankBgpAggregate(),
    AGGREGATE_PATHS,
  )

function prefixOps<V extends object>(path: string[], before: V | undefined, after: V, blank: V, paths: FieldPaths<V>) {
  const ops = fieldOps<V>(path, before ?? blank, after, paths)
  return !before && ops.length === 0 ? [{ op: 'set', path } satisfies ConfigOp] : ops
}

// --- redistribution ---------------------------------------------------------------

export const bgpRedistributePath = (root: string[], family: BgpFamilyInfo) =>
  bgpFamilyPath(root, family, 'redistribute')

export const BGP_REDISTRIBUTE_SOURCES: Record<BgpFamily, string[]> = {
  ipv4: ['babel', 'connected', 'isis', 'kernel', 'nhrp', 'ospf', 'rip', 'static'],
  ipv6: ['babel', 'connected', 'isis', 'kernel', 'nhrp', 'ospfv3', 'ripng', 'static'],
}

// --- VRFs and VPNs -----------------------------------------------------------------

/** How the routes of one family get into other VRFs and VPNs. */
export interface BgpLeaking {
  importVrfs: string[]
  importVrfRouteMap: string
  importVpn: boolean
  exportVpn: boolean
  importRouteMap: string
  exportRouteMap: string
  routeDistinguisher: string
  targetsBoth: string
  targetsImport: string
  targetsExport: string
  label: string
  labelPerNexthop: boolean
  nexthop: string
  sid: string
}

const LEAKING_PATHS: FieldPaths<BgpLeaking> = {
  importVrfs: ['import', 'vrf'],
  importVrfRouteMap: ['route-map', 'vrf', 'import'],
  importVpn: ['import', 'vpn'],
  exportVpn: ['export', 'vpn'],
  importRouteMap: ['route-map', 'vpn', 'import'],
  exportRouteMap: ['route-map', 'vpn', 'export'],
  routeDistinguisher: ['rd', 'vpn', 'export'],
  targetsBoth: ['route-target', 'vpn', 'both'],
  targetsImport: ['route-target', 'vpn', 'import'],
  targetsExport: ['route-target', 'vpn', 'export'],
  label: ['label', 'vpn', 'export'],
  labelPerNexthop: ['label', 'vpn', 'allocation-mode', 'per-nexthop'],
  nexthop: ['nexthop', 'vpn', 'export'],
  sid: ['sid', 'vpn', 'export'],
}

const LEAKING_NODES = ['import', 'export', 'route-map', 'rd', 'route-target', 'label', 'nexthop', 'sid'].map((name) => [
  name,
])

const blankLeaking = (): BgpLeaking => ({
  importVrfs: [],
  importVrfRouteMap: '',
  importVpn: false,
  exportVpn: false,
  importRouteMap: '',
  exportRouteMap: '',
  routeDistinguisher: '',
  targetsBoth: '',
  targetsImport: '',
  targetsExport: '',
  label: '',
  labelPerNexthop: false,
  nexthop: '',
  sid: '',
})

/** SRv6 for the VPNs of both families. */
export interface BgpSrv6 {
  locator: string
  sid: string
}

const SRV6_PATHS: FieldPaths<BgpSrv6> = { locator: ['srv6', 'locator'], sid: ['sid', 'vpn', 'per-vrf', 'export'] }

export type BgpLeakings = Record<BgpFamily, BgpLeaking> & { srv6: BgpSrv6 }

export function parseBgpLeakings(protocols: unknown): BgpLeakings {
  const bgp = child(protocols, 'bgp')
  const read = (node: string) =>
    readFields(['address-family', node].reduce(child, bgp), blankLeaking(), LEAKING_PATHS)
  return {
    ipv4: read('ipv4-unicast'),
    ipv6: read('ipv6-unicast'),
    srv6: readFields(bgp, { locator: '', sid: '' }, SRV6_PATHS),
  }
}

export const bgpLeakingsToOps = (root: string[], before: BgpLeakings, after: BgpLeakings): ConfigOp[] => [
  ...BGP_FAMILIES.flatMap((family) =>
    fieldOps(bgpFamilyPath(root, family), before[family.key], after[family.key], LEAKING_PATHS, LEAKING_NODES),
  ),
  ...fieldOps(bgpPath(root), before.srv6, after.srv6, SRV6_PATHS, [['srv6'], ['sid']]),
]

/** VyOS accepts the import from other VRFs only without any of the options for
 * VPNs. */
export function leakingConflict(leaking: BgpLeaking): string | undefined {
  const fromVrfs = leaking.importVrfs.length > 0 || leaking.importVrfRouteMap.trim()
  const vpn =
    leaking.importVpn || leaking.exportVpn || leaking.importRouteMap.trim() || leaking.exportRouteMap.trim()
  const identified = leaking.routeDistinguisher || leaking.targetsBoth || leaking.targetsImport || leaking.targetsExport
  if ((fromVrfs && vpn) || (leaking.importVrfs.length > 0 && identified.trim())) {
    return 'Not possible together with the settings for VPNs below.'
  }
}

/** One or more targets such as 65000:100 or 192.0.2.1:100, with spaces between
 * them. */
export function routeTargetError(input: string, several = true): string | undefined {
  const values = input.trim().split(' ')
  if (input.trim() === '') return
  const isValid = (value: string) => {
    const [, first] = /^([\d.]+):\d+$/.exec(value) ?? []
    return !!first && (/^\d+$/.test(first) || !ipv4Error(first))
  }
  if (values.every(isValid) && (several || values.length === 1)) return
  return `Enter a value like 64512:100${several ? ', or several with spaces between them' : ''}.`
}

/** A site of origin looks like a route target, but VyOS checks its numbers. */
export function siteOfOriginError(input: string): string | undefined {
  const error = routeTargetError(input, false)
  if (error || input.trim() === '') return error
  const [first, second] = input.trim().split(':')
  if (first.includes('.')) return Number(second) > 65535 ? 'After an address, enter a number up to 65535.' : undefined
  if (Number(first) > 65535) return 'Enter a number up to 65535, or an IPv4 address, before the colon.'
  return Number(second) > 4294967295 ? 'Enter a number up to 4294967295 after the colon.' : undefined
}

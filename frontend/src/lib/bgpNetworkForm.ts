import { BGP_FAMILIES, bgpPath, familyOf, type BgpFamily, type BgpFamilyInfo } from './bgpForm'
import { fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

/** What this router announces: networks, summaries and the routes it takes
 * over from elsewhere. */

export const bgpFamilyPath = (root: string[], family: BgpFamilyInfo, ...rest: string[]) =>
  bgpPath(root, 'address-family', family.node, ...rest)

// --- networks -----------------------------------------------------------------

export interface BgpNetworkOptions {
  routeMap: string
  /** Only for IPv4. */
  backdoor: boolean
  /** Only for IPv6. */
  pathLimit: string
}

export interface BgpNetwork extends BgpNetworkOptions {
  prefix: string
}

const NETWORK_PATHS: FieldPaths<BgpNetworkOptions> = {
  routeMap: ['route-map'],
  backdoor: ['backdoor'],
  pathLimit: ['path-limit'],
}

export const blankBgpNetwork = (): BgpNetworkOptions => ({ routeMap: '', backdoor: false, pathLimit: '' })

export const bgpNetworkPath = (root: string[], prefix: string) =>
  bgpFamilyPath(root, familyOf(prefix), 'network', prefix)

// --- summaries ------------------------------------------------------------------

export interface BgpAggregateOptions {
  routeMap: string
  summaryOnly: boolean
  asSet: boolean
}

export interface BgpAggregate extends BgpAggregateOptions {
  prefix: string
}

const AGGREGATE_PATHS: FieldPaths<BgpAggregateOptions> = {
  routeMap: ['route-map'],
  summaryOnly: ['summary-only'],
  asSet: ['as-set'],
}

export const blankBgpAggregate = (): BgpAggregateOptions => ({ routeMap: '', summaryOnly: false, asSet: false })

export const bgpAggregatePath = (root: string[], prefix: string) =>
  bgpFamilyPath(root, familyOf(prefix), 'aggregate-address', prefix)

// --- both -----------------------------------------------------------------------

function readPrefixes<V extends object>(protocols: unknown, list: string, blank: V, fields: FieldPaths<V>) {
  return BGP_FAMILIES.flatMap(({ node }) =>
    readEntries<V & { prefix: string }, 'prefix'>(['bgp', 'address-family', node, list].reduce(child, protocols), {
      id: 'prefix',
      blank: blank as unknown as Omit<V & { prefix: string }, 'prefix'>,
      fields: fields as unknown as FieldPaths<Omit<V & { prefix: string }, 'prefix'>>,
    }).sort((a, b) => compareNames(a.prefix, b.prefix)),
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
  prefixes: string[],
  options: BgpNetworkOptions,
): ConfigOp[] {
  return prefixes.flatMap((prefix) => {
    const { isIpv6 } = familyOf(prefix)
    const after = { ...options, prefix, ...(isIpv6 ? { backdoor: false } : { pathLimit: '' }) }
    return prefixOps(bgpNetworkPath(root, prefix), before, after, blankBgpNetwork(), NETWORK_PATHS)
  })
}

export const bgpAggregateToOps = (root: string[], before: BgpAggregate | undefined, after: BgpAggregate): ConfigOp[] =>
  prefixOps(bgpAggregatePath(root, after.prefix.trim()), before, after, blankBgpAggregate(), AGGREGATE_PATHS)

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

export type BgpLeakings = Record<BgpFamily, BgpLeaking>

export function parseBgpLeakings(protocols: unknown): BgpLeakings {
  const read = (node: string) =>
    readFields(['bgp', 'address-family', node].reduce(child, protocols), blankLeaking(), LEAKING_PATHS)
  return { ipv4: read('ipv4-unicast'), ipv6: read('ipv6-unicast') }
}

export const bgpLeakingsToOps = (root: string[], before: BgpLeakings, after: BgpLeakings): ConfigOp[] =>
  BGP_FAMILIES.flatMap((family) =>
    fieldOps(bgpFamilyPath(root, family), before[family.key], after[family.key], LEAKING_PATHS, LEAKING_NODES),
  )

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
  if (values.every((value) => /^[\d.]+:\d+$/.test(value)) && (several || values.length === 1)) return
  return `Enter a value like 64512:100${several ? ', or several with spaces between them' : ''}.`
}

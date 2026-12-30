import { fieldOps, readFields, type FieldPaths } from './configOps'
import { isRecord } from './configTree'
import { ipAddressError, ipv6Groups, numberError } from './fieldChecks'
import { ipv4ToInt } from './ipv4'
import { policyRulePath, type PolicyNode, type PolicyRule } from './policyParse'
import type { ConfigOp } from './vyosApi'

export const ROUTE_MAP_PROTOCOLS = [
  'babel',
  'bgp',
  'connected',
  'isis',
  'kernel',
  'ospf',
  'ospfv3',
  'rip',
  'ripng',
  'static',
  'table',
  'vnc',
]

export const WELL_KNOWN_COMMUNITIES = [
  'no-export',
  'no-advertise',
  'local-as',
  'no-peer',
  'blackhole',
  'graceful-shutdown',
  'accept-own',
  'accept-own-nexthop',
  'route-filter-v4',
  'route-filter-v6',
  'route-filter-translated-v4',
  'route-filter-translated-v6',
  'llgr-stale',
  'no-llgr',
]

/** The kinds of EVPN routes. */
export const EVPN_ROUTE_TYPES: Record<string, string> = {
  ead: 'Links to a device (type 1)',
  macip: 'MAC and IP addresses (type 2)',
  multicast: 'Multicast (type 3)',
  es: 'Ethernet segments (type 4)',
  prefix: 'IP networks (type 5)',
}

/** Those that VyOS knew until 2026.03. */
export const EARLY_EVPN_ROUTE_TYPES = ['macip', 'multicast', 'prefix']

/** Newer versions of VyOS also accept the numbers of the types. */
export const EVPN_ROUTE_LABELS: Record<string, string> = {
  ...EVPN_ROUTE_TYPES,
  ...Object.fromEntries(Object.values(EVPN_ROUTE_TYPES).map((label, index) => [String(index + 1), label])),
}

export const BANDWIDTHS = ['cumulative', 'num-multipaths']

export interface RouteMapRuleValues {
  action: string
  description: string
  call: string
  goto: string
  next: boolean
  /** An older way to write `goto`. */
  continueWith: string
  matchPrefixList: string
  matchPrefixList6: string
  matchAsPath: string
  matchCommunity: string
  matchCommunityExactly: boolean
  matchProtocol: string
  matchMetric: string
  matchLocalPreference: string
  matchTag: string
  setMetric: string
  setLocalPreference: string
  setWeight: string
  setOrigin: string
  setTag: string
  setAsPathPrepend: string
  setAsPathExclude: string
  addCommunities: string[]
  replaceCommunities: string[]
  removeCommunities: boolean
  removeCommunityList: string
  matchOrigin: string
  matchAccessList: string
  matchPrefixLength: string
  matchAccessList6: string
  matchPrefixLength6: string
  matchNextHop: string
  matchNextHopPrefixList: string
  matchNextHopAccessList: string
  matchNextHopLength: string
  matchNextHopType: string
  matchNextHop6: string
  matchNextHopPrefixList6: string
  matchNextHopAccessList6: string
  matchNextHopType6: string
  /** 0.0.0.0 stands for the routes of the router itself. */
  matchPeer: string
  matchSourcePeer: string
  matchSourcePrefixList: string
  matchSourceAccessList: string
  matchInterface: string
  matchSourceVrf: string
  matchLargeCommunity: string
  matchExtendedCommunity: string
  matchRpki: string
  matchRpkiCommunity: string
  matchEvpnType: string
  matchEvpnVni: string
  matchEvpnDistinguisher: string
  matchEvpnDefault: boolean
  setMetricType: string
  setNextHop: string
  setNextHop6: string
  setNextHop6Local: string
  setNextHop6Peer: boolean
  setNextHop6PreferGlobal: boolean
  setSource: string
  setDistance: string
  setTable: string
  setAsPathPrependLast: string
  setOriginatorId: string
  /** Only works together with the address. */
  setAggregatorAs: string
  setAggregatorIp: string
  setAtomicAggregate: boolean
  addLargeCommunities: string[]
  replaceLargeCommunities: string[]
  removeLargeCommunities: boolean
  removeLargeCommunityList: string
  setRouteTargets: string[]
  setSitesOfOrigin: string[]
  setBandwidth: string
  setBandwidthNonTransitive: boolean
  removeExtendedCommunities: boolean
  setEvpnGateway4: string
  setEvpnGateway6: string
  setVpnOverGre: boolean
}

export interface RouteMapRule extends RouteMapRuleValues {
  /** The options that the form doesn't know, such as "ip nexthop type". */
  otherMatch: string[]
  otherSet: string[]
}

export const blankRouteMapRule = (): RouteMapRuleValues => ({
  action: '',
  description: '',
  call: '',
  goto: '',
  next: false,
  continueWith: '',
  matchPrefixList: '',
  matchPrefixList6: '',
  matchAsPath: '',
  matchCommunity: '',
  matchCommunityExactly: false,
  matchProtocol: '',
  matchMetric: '',
  matchLocalPreference: '',
  matchTag: '',
  setMetric: '',
  setLocalPreference: '',
  setWeight: '',
  setOrigin: '',
  setTag: '',
  setAsPathPrepend: '',
  setAsPathExclude: '',
  addCommunities: [],
  replaceCommunities: [],
  removeCommunities: false,
  removeCommunityList: '',
  matchOrigin: '',
  matchAccessList: '',
  matchPrefixLength: '',
  matchAccessList6: '',
  matchPrefixLength6: '',
  matchNextHop: '',
  matchNextHopPrefixList: '',
  matchNextHopAccessList: '',
  matchNextHopLength: '',
  matchNextHopType: '',
  matchNextHop6: '',
  matchNextHopPrefixList6: '',
  matchNextHopAccessList6: '',
  matchNextHopType6: '',
  matchPeer: '',
  matchSourcePeer: '',
  matchSourcePrefixList: '',
  matchSourceAccessList: '',
  matchInterface: '',
  matchSourceVrf: '',
  matchLargeCommunity: '',
  matchExtendedCommunity: '',
  matchRpki: '',
  matchRpkiCommunity: '',
  matchEvpnType: '',
  matchEvpnVni: '',
  matchEvpnDistinguisher: '',
  matchEvpnDefault: false,
  setMetricType: '',
  setNextHop: '',
  setNextHop6: '',
  setNextHop6Local: '',
  setNextHop6Peer: false,
  setNextHop6PreferGlobal: false,
  setSource: '',
  setDistance: '',
  setTable: '',
  setAsPathPrependLast: '',
  setOriginatorId: '',
  setAggregatorAs: '',
  setAggregatorIp: '',
  setAtomicAggregate: false,
  addLargeCommunities: [],
  replaceLargeCommunities: [],
  removeLargeCommunities: false,
  removeLargeCommunityList: '',
  setRouteTargets: [],
  setSitesOfOrigin: [],
  setBandwidth: '',
  setBandwidthNonTransitive: false,
  removeExtendedCommunities: false,
  setEvpnGateway4: '',
  setEvpnGateway6: '',
  setVpnOverGre: false,
})

const PATHS: FieldPaths<RouteMapRuleValues> = {
  action: ['action'],
  description: ['description'],
  call: ['call'],
  goto: ['on-match', 'goto'],
  next: ['on-match', 'next'],
  continueWith: ['continue'],
  matchPrefixList: ['match', 'ip', 'address', 'prefix-list'],
  matchPrefixList6: ['match', 'ipv6', 'address', 'prefix-list'],
  matchAsPath: ['match', 'as-path'],
  matchCommunity: ['match', 'community', 'community-list'],
  matchCommunityExactly: ['match', 'community', 'exact-match'],
  matchProtocol: ['match', 'protocol'],
  matchMetric: ['match', 'metric'],
  matchLocalPreference: ['match', 'local-preference'],
  matchTag: ['match', 'tag'],
  setMetric: ['set', 'metric'],
  setLocalPreference: ['set', 'local-preference'],
  setWeight: ['set', 'weight'],
  setOrigin: ['set', 'origin'],
  setTag: ['set', 'tag'],
  setAsPathPrepend: ['set', 'as-path', 'prepend'],
  setAsPathExclude: ['set', 'as-path', 'exclude'],
  addCommunities: ['set', 'community', 'add'],
  replaceCommunities: ['set', 'community', 'replace'],
  removeCommunities: ['set', 'community', 'none'],
  removeCommunityList: ['set', 'community', 'delete'],
  matchOrigin: ['match', 'origin'],
  matchAccessList: ['match', 'ip', 'address', 'access-list'],
  matchPrefixLength: ['match', 'ip', 'address', 'prefix-len'],
  matchAccessList6: ['match', 'ipv6', 'address', 'access-list'],
  matchPrefixLength6: ['match', 'ipv6', 'address', 'prefix-len'],
  matchNextHop: ['match', 'ip', 'nexthop', 'address'],
  matchNextHopPrefixList: ['match', 'ip', 'nexthop', 'prefix-list'],
  matchNextHopAccessList: ['match', 'ip', 'nexthop', 'access-list'],
  matchNextHopLength: ['match', 'ip', 'nexthop', 'prefix-len'],
  matchNextHopType: ['match', 'ip', 'nexthop', 'type'],
  matchNextHop6: ['match', 'ipv6', 'nexthop', 'address'],
  matchNextHopPrefixList6: ['match', 'ipv6', 'nexthop', 'prefix-list'],
  matchNextHopAccessList6: ['match', 'ipv6', 'nexthop', 'access-list'],
  matchNextHopType6: ['match', 'ipv6', 'nexthop', 'type'],
  matchPeer: ['match', 'peer'],
  matchSourcePeer: ['match', 'source-peer'],
  matchSourcePrefixList: ['match', 'ip', 'route-source', 'prefix-list'],
  matchSourceAccessList: ['match', 'ip', 'route-source', 'access-list'],
  matchInterface: ['match', 'interface'],
  matchSourceVrf: ['match', 'source-vrf'],
  matchLargeCommunity: ['match', 'large-community', 'large-community-list'],
  matchExtendedCommunity: ['match', 'extcommunity'],
  matchRpki: ['match', 'rpki'],
  matchRpkiCommunity: ['match', 'rpki-extcommunity'],
  matchEvpnType: ['match', 'evpn', 'route-type'],
  matchEvpnVni: ['match', 'evpn', 'vni'],
  matchEvpnDistinguisher: ['match', 'evpn', 'rd'],
  matchEvpnDefault: ['match', 'evpn', 'default-route'],
  setMetricType: ['set', 'metric-type'],
  setNextHop: ['set', 'ip-next-hop'],
  setNextHop6: ['set', 'ipv6-next-hop', 'global'],
  setNextHop6Local: ['set', 'ipv6-next-hop', 'local'],
  setNextHop6Peer: ['set', 'ipv6-next-hop', 'peer-address'],
  setNextHop6PreferGlobal: ['set', 'ipv6-next-hop', 'prefer-global'],
  setSource: ['set', 'src'],
  setDistance: ['set', 'distance'],
  setTable: ['set', 'table'],
  setAsPathPrependLast: ['set', 'as-path', 'prepend-last-as'],
  setOriginatorId: ['set', 'originator-id'],
  setAggregatorAs: ['set', 'aggregator', 'as'],
  setAggregatorIp: ['set', 'aggregator', 'ip'],
  setAtomicAggregate: ['set', 'atomic-aggregate'],
  addLargeCommunities: ['set', 'large-community', 'add'],
  replaceLargeCommunities: ['set', 'large-community', 'replace'],
  removeLargeCommunities: ['set', 'large-community', 'none'],
  removeLargeCommunityList: ['set', 'large-community', 'delete'],
  setRouteTargets: ['set', 'extcommunity', 'rt'],
  setSitesOfOrigin: ['set', 'extcommunity', 'soo'],
  setBandwidth: ['set', 'extcommunity', 'bandwidth'],
  setBandwidthNonTransitive: ['set', 'extcommunity', 'bandwidth-non-transitive'],
  removeExtendedCommunities: ['set', 'extcommunity', 'none'],
  setEvpnGateway4: ['set', 'evpn', 'gateway', 'ipv4'],
  setEvpnGateway6: ['set', 'evpn', 'gateway', 'ipv6'],
  setVpnOverGre: ['set', 'l3vpn-nexthop', 'encapsulation', 'gre'],
}

export function parseRouteMapRule(rule: unknown): RouteMapRule {
  const known = Object.values(PATHS).map((path) => `${path.join(' ')} `)
  // The start of a known path is a node that is left without any options.
  const others = leafPaths(rule).filter((leaf) => !known.some((path) => path.startsWith(`${leaf.join(' ')} `)))
  const below = (node: string) => others.filter((path) => path[0] === node).map((path) => path.slice(1).join(' '))
  return { ...readFields(rule, blankRouteMapRule(), PATHS), otherMatch: below('match'), otherSet: below('set') }
}

/** The paths of all values, flags and empty nodes. */
function leafPaths(node: unknown, path: string[] = []): string[][] {
  if (!isRecord(node) || Object.keys(node).length === 0) return [path]
  return Object.entries(node).flatMap(([key, value]) => leafPaths(value, [...path, key]))
}

/** An empty `on-match` counts as set for VyOS, which rejects it for `deny`. */
export function routeMapRuleToOps(
  rule: PolicyRule,
  before: RouteMapRuleValues | undefined,
  after: RouteMapRuleValues,
): ConfigOp[] {
  return fieldOps(policyRulePath('route-map', rule), before ?? blankRouteMapRule(), after, PATHS, [['on-match']])
}

export function communityError(input: string): string | undefined {
  const parts = /^(\d+):(\d+)$/.exec(input)
  if (WELL_KNOWN_COMMUNITIES.includes(input) || (parts && Number(parts[1]) <= 65535 && Number(parts[2]) <= 65535)) return
  return 'Enter two numbers up to 65535 like 64512:100, or a name like no-export.'
}

/** The routing service takes global and link-local addresses in different
 * fields, and no others. */
export function nextHop6Error(input: string, linkLocal: boolean): string | undefined {
  const error = ipAddressError(input, 'IPv6')
  const groups = ipv6Groups(input.trim())
  if (error || !groups) return error
  if ((groups[0] & 0xffc0) === 0xfe80) {
    return linkLocal ? undefined : 'Enter this address under “Set link-local next hop”.'
  }
  if (linkLocal) return 'Enter an address that starts with fe80.'
  const isUnusable = groups[0] >= 0xff00 || (groups.slice(0, 7).every((group) => group === 0) && groups[7] <= 1)
  return isUnusable ? 'Enter the global address of a router.' : undefined
}

export function metricError(input: string): string | undefined {
  if (/^[+-]0+$/.test(input.trim())) return 'Enter a change other than 0.'
  if (/^([+-]?\d+|[+-]?rtt)?$/.test(input.trim())) return
  return 'Enter a number, a change like +10 or -10, or rtt.'
}

export function asPathError(input: string): string | undefined {
  const numbers = input.trim().split(/\s+/)
  if (input.trim() === '' || numbers.every((text) => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) < 2 ** 32 - 1)) return
  return 'Enter AS numbers with spaces between them.'
}

export function largeCommunityValueError(input: string): string | undefined {
  const parts = input.split(':')
  if (parts.length === 3 && parts.every((part) => isNumberUpTo(part, 2 ** 32 - 1))) return
  return 'Enter three numbers up to 4294967295 like 64512:1:100.'
}

/** A route target or site of origin. VyOS also takes several in one value. */
export function extendedCommunityError(input: string): string | undefined {
  const isValid = (text: string) => {
    const [left, right, ...rest] = text.split(':')
    if (right === undefined || rest.length > 0) return false
    return left.includes('.')
      ? ipv4ToInt(left) !== undefined && isNumberUpTo(right, 65535)
      : isNumberUpTo(left, 65535) && isNumberUpTo(right, 2 ** 32 - 1)
  }
  if (input.trim().split(/\s+/).every(isValid)) return
  return 'Enter an AS number up to 65535 or an address, and a number, like 64512:100 or 192.0.2.1:100.'
}

export function bandwidthError(input: string): string | undefined {
  const value = input.trim()
  if (BANDWIDTHS.includes(value) || !numberError(value, 1, 25600)) return
  return `Enter a number from 1 to 25600, ${BANDWIDTHS.join(' or ')}.`
}

export function distinguisherError(input: string): string | undefined {
  const value = input.trim()
  const [left, right] = value.split(':')
  if (value === '' || (/^[^:]+:\d+$/.test(value) && (/^\d+$/.test(left) || ipv4ToInt(left) !== undefined) && right)) return
  return 'Enter two parts like 64512:100 or 192.0.2.1:100.'
}

const isNumberUpTo = (text: string, max: number) => /^\d+$/.test(text) && Number(text) <= max

/** Where a route goes on after a match, if it does. If several options are
 * set, `goto` wins. VyOS rejects `continue` together with `next`. */
export function jumpOf({ goto, next, continueWith }: RouteMapRuleValues): { rule?: string; next?: true } | undefined {
  if (goto.trim()) return { rule: goto.trim() }
  if (next) return { next: true }
  if (continueWith.trim()) return { rule: continueWith.trim() }
}

const IPV4_MATCHES: (keyof RouteMapRuleValues)[] = [
  'matchPrefixList',
  'matchAccessList',
  'matchPrefixLength',
  'matchNextHop',
  'matchNextHopPrefixList',
  'matchNextHopAccessList',
  'matchNextHopLength',
  'matchNextHopType',
  'matchSourcePrefixList',
  'matchSourceAccessList',
]
const IPV6_MATCHES: (keyof RouteMapRuleValues)[] = [
  'matchPrefixList6',
  'matchAccessList6',
  'matchPrefixLength6',
  'matchNextHop6',
  'matchNextHopPrefixList6',
  'matchNextHopAccessList6',
  'matchNextHopType6',
]

/** The lists that VyOS doesn't look for, so that a missing one goes unnoticed.
 * It rejects the commit for all others. */
const UNCHECKED_LISTS: [keyof RouteMapRuleValues, PolicyNode, string][] = [
  ['matchAsPath', 'as-path-list', 'AS path list'],
  ['matchAccessList', 'access-list', 'access list'],
  ['matchAccessList6', 'access-list6', 'IPv6 access list'],
  ['matchNextHopPrefixList', 'prefix-list', 'IPv4 prefix list'],
  ['matchNextHopAccessList', 'access-list', 'access list'],
  ['matchSourcePrefixList', 'prefix-list', 'IPv4 prefix list'],
  ['matchSourceAccessList', 'access-list', 'access list'],
]

/** Why a rule that VyOS accepts doesn't do what it seems to. `names` returns
 * the lists and route maps that exist. */
export function routeMapRuleWarnings(values: RouteMapRuleValues, names: (node: PolicyNode) => string[]): string[] {
  const isSet = (key: keyof RouteMapRuleValues) => !isBlank(values[key])
  const missing = UNCHECKED_LISTS.filter(([key, node]) => isSet(key) && !names(node).includes(String(values[key]).trim()))
  const call = values.call.trim()
  const changes = Object.entries<string[]>(PATHS).some(
    ([key, path]) => path[0] === 'set' && isSet(key as keyof RouteMapRuleValues),
  )

  return [
    IPV4_MATCHES.some(isSet) &&
      IPV6_MATCHES.some(isSet) &&
      'A route is either IPv4 or IPv6, but the rule asks for both, so it never matches. Use two rules.',
    ...missing.map(([key, , kind]) => `There is no ${kind} ${values[key]}, so the rule never matches.`),
    call && !names('route-map').includes(call) && `There is no route map ${call}, so it is ignored.`,
    values.action === 'deny' && changes && 'The changes have no effect, because the rule drops the route.',
    isSet('setAggregatorAs') !== isSet('setAggregatorIp') &&
      'The aggregator needs both an AS number and an address, or nothing changes.',
    values.goto.trim() &&
      (values.next || values.continueWith.trim()) &&
      'Only one way to continue applies, and VyOS can choose another one after each change. Keep one of them.',
  ].filter((warning) => typeof warning === 'string' && warning !== '') as string[]
}

export const isBlank = (value: string | boolean | string[]) =>
  Array.isArray(value) ? value.length === 0 : typeof value === 'string' ? !value.trim() : !value

import { fieldOps, readFields, type FieldPaths } from './configOps'
import { isRecord } from './configTree'
import { policyRulePath, type PolicyRule } from './policyParse'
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

export interface RouteMapRuleValues {
  action: string
  description: string
  call: string
  goto: string
  next: boolean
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
}

export interface RouteMapRule extends RouteMapRuleValues {
  /** Whether the rule has options that the form doesn't know. */
  otherMatch: boolean
  otherSet: boolean
}

export const blankRouteMapRule = (): RouteMapRuleValues => ({
  action: '',
  description: '',
  call: '',
  goto: '',
  next: false,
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
})

const PATHS: FieldPaths<RouteMapRuleValues> = {
  action: ['action'],
  description: ['description'],
  call: ['call'],
  goto: ['on-match', 'goto'],
  next: ['on-match', 'next'],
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
}

export function parseRouteMapRule(rule: unknown): RouteMapRule {
  const known = Object.values(PATHS).map((path) => `${path.join(' ')} `)
  // The start of a known path is a node that is left without any options.
  const others = leafPaths(rule).filter((leaf) => !known.some((path) => path.startsWith(`${leaf.join(' ')} `)))
  return {
    ...readFields(rule, blankRouteMapRule(), PATHS),
    otherMatch: others.some(([node]) => node === 'match'),
    otherSet: others.some(([node]) => node === 'set'),
  }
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

export function metricError(input: string): string | undefined {
  if (/^([+-]?\d+|[+-]?rtt)?$/.test(input.trim())) return
  return 'Enter a number, a change like +10 or -10, or rtt.'
}

export function asPathError(input: string): string | undefined {
  const numbers = input.trim().split(/\s+/)
  if (input.trim() === '' || numbers.every((text) => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) < 2 ** 32 - 1)) return
  return 'Enter AS numbers with spaces between them.'
}

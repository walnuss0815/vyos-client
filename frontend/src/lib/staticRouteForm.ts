import { entryOps, fieldOps, readFields, type FieldPaths } from './configOps'
import { asArray, asString, child, isRecord } from './configTree'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

export type RouteFamily = 'ipv4' | 'ipv6'

const NODES = { ipv4: 'route', ipv6: 'route6' }

/** A next hop or an outgoing interface. */
export interface RoutePath {
  via: string
  distance: string
  disabled: boolean
  vrf: string
  segments: string
  /** From here on only for a next hop. */
  interface: string
  bfd: boolean
  bfdProfile: string
  bfdMultiHop: boolean
  bfdSource: string
}

/** Drops the traffic: without a word as "blackhole", with an error to the
 * sender as "reject". */
export interface Discard {
  active: boolean
  distance: string
  tag: string
  disabled: boolean
}

export interface StaticRouteValues {
  description: string
  nextHops: RoutePath[]
  interfaces: RoutePath[]
  /** IPv4 only. */
  dhcpInterfaces: string[]
  blackhole: Discard
  reject: Discard
}

export interface StaticRoute extends StaticRouteValues {
  destination: string
}

export const DISCARD_KINDS = ['blackhole', 'reject'] as const
export type DiscardKind = (typeof DISCARD_KINDS)[number]

const PATH_FIELDS: FieldPaths<Omit<RoutePath, 'via'>> = {
  distance: ['distance'],
  disabled: ['disable'],
  vrf: ['vrf'],
  segments: ['segments'],
  interface: ['interface'],
  bfd: ['bfd'],
  bfdProfile: ['bfd', 'profile'],
  bfdMultiHop: ['bfd', 'multi-hop'],
  bfdSource: ['bfd', 'multi-hop', 'source-address'],
}
const DISCARD_FIELDS: FieldPaths<Discard> = {
  active: [],
  distance: ['distance'],
  tag: ['tag'],
  disabled: ['disable'],
}

export const blankRoutePath = (): RoutePath => ({
  via: '',
  distance: '',
  disabled: false,
  vrf: '',
  segments: '',
  interface: '',
  bfd: false,
  bfdProfile: '',
  bfdMultiHop: false,
  bfdSource: '',
})
export const blankDiscard = (): Discard => ({ active: false, distance: '', tag: '', disabled: false })

export const blankStaticRoute = (): StaticRouteValues => ({
  description: '',
  nextHops: [],
  interfaces: [],
  dhcpInterfaces: [],
  blackhole: blankDiscard(),
  reject: blankDiscard(),
})

/** `base` is the path of `protocols`, of the router or of a VRF. Without a
 * `table`, the main one: that of the normal routes. A VRF has no others. */
export const staticRoutePath = (base: string[], family: RouteFamily, destination: string, table?: string) => [
  ...(table ? tablePath(table) : [...base, 'static']),
  NODES[family],
  destination,
]

export const tablePath = (table: string, ...rest: string[]) => ['protocols', 'static', 'table', table, ...rest]

export const DEFAULT_ROUTES: Record<RouteFamily, string> = { ipv4: '0.0.0.0/0', ipv6: '::/0' }
export const isDefaultRoute = (destination: string) => destination.endsWith('/0')

/** Whether the route leads somewhere, unless all its paths are down. */
export const hasActivePath = (route: StaticRoute) =>
  route.dhcpInterfaces.length > 0 || [...route.nextHops, ...route.interfaces].some((path) => !path.disabled)

/** Whether the route drops the traffic if no path works. */
export const hasActiveDiscard = (route: StaticRoute) =>
  DISCARD_KINDS.some((kind) => route[kind].active && !route[kind].disabled)

/** Each path of a route in short, such as "192.0.2.1 distance 10". */
export function describePaths(route: StaticRoute): string[] {
  const describe = (path: string, options: Partial<RoutePath & Discard>) =>
    [
      path,
      options.interface && `on ${options.interface}`,
      options.vrf && `in VRF ${options.vrf}`,
      options.distance && `distance ${options.distance}`,
      options.tag && `tag ${options.tag}`,
      options.bfd && 'with BFD',
      options.disabled && '(disabled)',
    ]
      .filter(Boolean)
      .join(' ')
  const paths = [
    ...route.nextHops.map((path) => describe(path.via, path)),
    ...route.interfaces.map((path) => describe(path.via, path)),
    ...route.dhcpInterfaces.map((name) => `DHCP gateway on ${name}`),
    ...DISCARD_KINDS.filter((kind) => route[kind].active).map((kind) => describe(kind, route[kind])),
  ]
  return paths.length > 0 ? paths : ['none']
}

/** Reads the routes from the configuration below `protocols`. */
export function parseStaticRoutes(protocols: unknown, family: RouteFamily, table?: string): StaticRoute[] {
  const main = child(protocols, 'static')
  const routes = child(table ? child(child(main, 'table'), table) : main, NODES[family])
  return Object.entries(isRecord(routes) ? routes : {})
    .sort(([a], [b]) => compareNames(a, b))
    .map(([destination, route]) => ({
      destination,
      description: asString(child(route, 'description')) ?? '',
      nextHops: parsePaths(child(route, 'next-hop')),
      interfaces: parsePaths(child(route, 'interface')),
      dhcpInterfaces: asArray(child(route, 'dhcp-interface')),
      blackhole: readFields(child(route, 'blackhole'), blankDiscard(), DISCARD_FIELDS),
      reject: readFields(child(route, 'reject'), blankDiscard(), DISCARD_FIELDS),
    }))
}

function parsePaths(node: unknown): RoutePath[] {
  return Object.entries(isRecord(node) ? node : {})
    .sort(([a], [b]) => compareNames(a, b))
    .map(([via, options]) => ({
      ...readFields<Omit<RoutePath, 'via'>>(options, blankRoutePath(), PATH_FIELDS),
      via,
    }))
}

/** Drops what belongs to an option that is off. */
function withoutUnused(path: RoutePath): RoutePath {
  const bfdMultiHop = path.bfd && path.bfdMultiHop
  return {
    ...path,
    bfdMultiHop,
    bfdProfile: path.bfd ? path.bfdProfile : '',
    bfdSource: bfdMultiHop ? path.bfdSource : '',
  }
}

export function staticRouteToOps(
  base: string[],
  family: RouteFamily,
  destination: string,
  before: StaticRouteValues | undefined,
  after: StaticRouteValues,
  table?: string,
): ConfigOp[] {
  const path = staticRoutePath(base, family, destination, table)
  const old = before ?? blankStaticRoute()
  const { via: _, ...blank } = blankRoutePath()
  const pathOps = (node: string, key: 'nextHops' | 'interfaces') =>
    entryOps({
      path: [...path, node],
      id: 'via',
      before: old[key],
      after: after[key].map(withoutUnused),
      blank,
      fields: PATH_FIELDS,
      nodes: [['bfd'], ['bfd', 'multi-hop']],
    })

  return [
    ...pathOps('next-hop', 'nextHops'),
    ...pathOps('interface', 'interfaces'),
    ...fieldOps<StaticRouteValues>(path, old, after, {
      description: ['description'],
      dhcpInterfaces: ['dhcp-interface'],
    }),
    ...DISCARD_KINDS.flatMap((kind) =>
      fieldOps([...path, kind], old[kind], after[kind].active ? after[kind] : blankDiscard(), DISCARD_FIELDS, [[]]),
    ),
  ]
}

const SETTINGS_FIELDS = { routeMap: ['route-map'] }

/** Reads what applies to all static routes from the configuration below
 * `protocols`. */
export const parseStaticSettings = (protocols: unknown) =>
  readFields(child(protocols, 'static'), { routeMap: '' }, SETTINGS_FIELDS)

type StaticSettings = ReturnType<typeof parseStaticSettings>

export const staticSettingsToOps = (before: StaticSettings, after: StaticSettings): ConfigOp[] =>
  fieldOps(['protocols', 'static'], before, after, SETTINGS_FIELDS)

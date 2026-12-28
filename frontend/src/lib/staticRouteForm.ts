import { entryOps, fieldOps, readFields, type FieldPaths } from './configOps'
import { asArray, child, isRecord } from './configTree'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

export type RouteFamily = 'ipv4' | 'ipv6'

const NODES = { ipv4: 'route', ipv6: 'route6' }

/** A next hop or an outgoing interface. */
export interface RoutePath {
  via: string
  distance: string
  disabled: boolean
}

/** Drops the traffic: without a word as "blackhole", with an error to the
 * sender as "reject". */
export interface Discard {
  active: boolean
  distance: string
  tag: string
}

export interface StaticRouteValues {
  nextHops: RoutePath[]
  interfaces: RoutePath[]
  /** IPv4 only. */
  dhcpInterfaces: string[]
  blackhole: Discard
  reject: Discard
}

export interface StaticRoute extends StaticRouteValues {
  destination: string
  /** Not in the form, because only newer versions of VyOS have it. */
  disabledDiscards: DiscardKind[]
}

export const DISCARD_KINDS = ['blackhole', 'reject'] as const
export type DiscardKind = (typeof DISCARD_KINDS)[number]

const PATH_FIELDS: FieldPaths<Omit<RoutePath, 'via'>> = { distance: ['distance'], disabled: ['disable'] }
const DISCARD_FIELDS: FieldPaths<Discard> = { active: [], distance: ['distance'], tag: ['tag'] }

export const blankRoutePath = (): RoutePath => ({ via: '', distance: '', disabled: false })
export const blankDiscard = (): Discard => ({ active: false, distance: '', tag: '' })

export const blankStaticRoute = (): StaticRouteValues => ({
  nextHops: [],
  interfaces: [],
  dhcpInterfaces: [],
  blackhole: blankDiscard(),
  reject: blankDiscard(),
})

/** Without a `table`, the main one: that of the normal routes. */
export const staticRoutePath = (family: RouteFamily, destination: string, table?: string) => [
  ...(table ? tablePath(table) : ['protocols', 'static']),
  NODES[family],
  destination,
]

export const tablePath = (table: string, ...rest: string[]) => ['protocols', 'static', 'table', table, ...rest]

export const DEFAULT_ROUTES: Record<RouteFamily, string> = { ipv4: '0.0.0.0/0', ipv6: '::/0' }
export const isDefaultRoute = (destination: string) => destination.endsWith('/0')

/** Each path of a route in short, such as "192.0.2.1 distance 10". */
export function describePaths(route: StaticRoute): string[] {
  const describe = (path: string, { distance, tag, disabled }: Partial<RoutePath & Discard>) =>
    [path, distance && `distance ${distance}`, tag && `tag ${tag}`, disabled && '(disabled)'].filter(Boolean).join(' ')
  const paths = [
    ...route.nextHops.map((path) => describe(path.via, path)),
    ...route.interfaces.map((path) => describe(path.via, path)),
    ...route.dhcpInterfaces.map((name) => `DHCP gateway on ${name}`),
    ...DISCARD_KINDS.filter((kind) => route[kind].active).map((kind) =>
      describe(kind, { ...route[kind], disabled: route.disabledDiscards.includes(kind) }),
    ),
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
      nextHops: parsePaths(child(route, 'next-hop')),
      interfaces: parsePaths(child(route, 'interface')),
      dhcpInterfaces: asArray(child(route, 'dhcp-interface')),
      blackhole: readFields(child(route, 'blackhole'), blankDiscard(), DISCARD_FIELDS),
      reject: readFields(child(route, 'reject'), blankDiscard(), DISCARD_FIELDS),
      disabledDiscards: DISCARD_KINDS.filter((kind) => child(child(route, kind), 'disable') !== undefined),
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

export function staticRouteToOps(
  family: RouteFamily,
  destination: string,
  before: StaticRouteValues | undefined,
  after: StaticRouteValues,
  table?: string,
): ConfigOp[] {
  const base = staticRoutePath(family, destination, table)
  const old = before ?? blankStaticRoute()
  const pathOps = (node: string, key: 'nextHops' | 'interfaces') =>
    entryOps({
      path: [...base, node],
      id: 'via',
      before: old[key],
      after: after[key],
      blank: { distance: '', disabled: false },
      fields: PATH_FIELDS,
    })

  return [
    ...pathOps('next-hop', 'nextHops'),
    ...pathOps('interface', 'interfaces'),
    ...fieldOps<StaticRouteValues>(base, old, after, { dhcpInterfaces: ['dhcp-interface'] }),
    ...DISCARD_KINDS.flatMap((kind) =>
      fieldOps([...base, kind], old[kind], after[kind].active ? after[kind] : blankDiscard(), DISCARD_FIELDS, [[]]),
    ),
  ]
}

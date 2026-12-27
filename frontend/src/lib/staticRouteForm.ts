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

export const staticRoutePath = (family: RouteFamily, destination: string) => [
  'protocols',
  'static',
  NODES[family],
  destination,
]

export const isDefaultRoute = (destination: string) => destination.endsWith('/0')

/** Reads the routes from the configuration below `protocols`. */
export function parseStaticRoutes(protocols: unknown, family: RouteFamily): StaticRoute[] {
  const routes = child(child(protocols, 'static'), NODES[family])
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
): ConfigOp[] {
  const base = staticRoutePath(family, destination)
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

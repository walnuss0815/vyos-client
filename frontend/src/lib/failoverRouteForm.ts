import { entryOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { isInIpv4Network } from './ipv4'
import { compareNames } from './sortable'
import type { StaticRoute } from './staticRouteForm'
import type { ConfigOp } from './vyosApi'

/** Where a gateway comes from: its address is known, or DHCP tells it. */
export const GATEWAY_SOURCES = ['next-hop', 'dhcp-interface'] as const
export type GatewaySource = (typeof GATEWAY_SOURCES)[number]

export interface FailoverTarget {
  address: string
  interface: string
  vrf: string
}

export interface FailoverGateway {
  source: GatewaySource
  /** The address, or the interface with DHCP. */
  via: string
  interface: string
  metric: string
  onlink: boolean
  type: string
  port: string
  timeout: string
  policy: string
  targets: FailoverTarget[]
}

export interface FailoverRoute {
  destination: string
  /** In the order in which VyOS uses them. */
  gateways: FailoverGateway[]
}

const GATEWAY_FIELDS: FieldPaths<Omit<FailoverGateway, 'source' | 'via'>> = {
  interface: ['interface'],
  metric: ['metric'],
  onlink: ['onlink'],
  type: ['check', 'type'],
  port: ['check', 'port'],
  timeout: ['check', 'timeout'],
  policy: ['check', 'policy'],
}
const TARGET_FIELDS: FieldPaths<Omit<FailoverTarget, 'address'>> = { interface: ['interface'], vrf: ['vrf'] }

const BLANK_GATEWAY: Omit<FailoverGateway, 'source' | 'via'> = {
  interface: '',
  metric: '',
  onlink: false,
  type: '',
  port: '',
  timeout: '',
  policy: '',
  targets: [],
}
const BLANK_TARGET = { interface: '', vrf: '' }

/** The metric that VyOS uses: the gateway with the lowest one comes first. */
export const orderOf = ({ metric }: Pick<FailoverGateway, 'metric'>) => Number(metric.trim() || 1)

/** The metric of all static routes in the kernel. */
export const STATIC_METRIC = 20

export function newGateway(gateways: FailoverGateway[]): FailoverGateway {
  const next = Math.max(0, ...gateways.map(orderOf)) + 1
  const metric = next === STATIC_METRIC ? next + 1 : Math.min(next, 255)
  return { ...BLANK_GATEWAY, source: 'next-hop', via: '', metric: String(metric) }
}

/** The targets with these addresses. Those that exist keep their options. */
export const withTargets = (targets: FailoverTarget[], addresses: string[]): FailoverTarget[] =>
  addresses.map((address) => targets.find((target) => target.address === address) ?? { ...BLANK_TARGET, address })

export const failoverRoutePath = (base: string[], destination: string) => [...base, 'failover', 'route', destination]

/** Reads the routes from the configuration below `protocols`. */
export const parseFailoverRoutes = (protocols: unknown): FailoverRoute[] =>
  childEntries(child(protocols, 'failover'), 'route').map(([destination, route]) => ({
    destination,
    gateways: GATEWAY_SOURCES.flatMap((source) =>
      childEntries(route, source).map(
        ([via, node]): FailoverGateway => ({
          ...readFields(node, BLANK_GATEWAY, GATEWAY_FIELDS),
          source,
          via,
          targets: childEntries(child(node, 'check'), 'target').map(([address, options]) => ({
            ...readFields(options, BLANK_TARGET, TARGET_FIELDS),
            address,
          })),
        }),
      ),
    ).sort((a, b) => orderOf(a) - orderOf(b) || compareNames(a.via, b.via)),
  }))

/** `base` is the path of `protocols`, of the router or of a VRF. */
export function failoverRouteToOps(
  base: string[],
  destination: string,
  before: FailoverGateway[],
  after: FailoverGateway[],
): ConfigOp[] {
  return GATEWAY_SOURCES.flatMap((source) => {
    const path = [...failoverRoutePath(base, destination), source]
    const [old, gateways] = [before, after].map((list) => list.filter((gateway) => gateway.source === source))
    return [
      ...entryOps<Omit<FailoverGateway, 'source'>, 'via'>({
        path,
        id: 'via',
        before: old,
        after: gateways,
        blank: BLANK_GATEWAY,
        fields: GATEWAY_FIELDS,
      }),
      ...gateways.flatMap(({ via, targets }) =>
        entryOps<FailoverTarget, 'address'>({
          path: [...path, via.trim(), 'check', 'target'],
          id: 'address',
          before: old.find((gateway) => gateway.via === via.trim())?.targets ?? [],
          after: targets,
          blank: BLANK_TARGET,
          fields: TARGET_FIELDS,
        }),
      ),
    ]
  })
}

/** The interface that a gateway is behind. */
export const interfaceOf = (gateway: FailoverGateway) =>
  gateway.interface.trim() || (gateway.source === 'dhcp-interface' ? gateway.via.trim() : '')

const gatewayName = ({ source, via }: FailoverGateway) =>
  source === 'dhcp-interface' ? `DHCP gateway on ${via.trim()}` : via.trim()

/** Such as "192.0.2.1 on eth0, ping 192.0.2.53". */
export function describeGateway(gateway: FailoverGateway): string {
  const { source, type, port, policy, targets } = gateway
  const check = { arp: 'ARP', tcp: `TCP port ${port} of` }[type] ?? 'ping'
  const addresses = targets.map(({ address }) => address).join(policy === 'all-available' ? ' and ' : ' or ')
  const place = source === 'next-hop' || gateway.interface ? ` on ${interfaceOf(gateway)}` : ''
  return `${gatewayName(gateway)}${place}, ${check} ${addresses}`
}

/** A target that the router doesn't reach over the gateway that it is for. */
export interface UnroutedTarget {
  /** Such as "192.0.2.1" or "the DHCP gateway on eth0". */
  gateway: string
  target: string
  /** Adds a static route that leads there. */
  op?: ConfigOp
  /** Why there is no such route. */
  problem?: string
}

interface CheckedRoute extends FailoverRoute {
  base: string[]
  staticRoutes: StaticRoute[]
  /** The addresses of each interface with their prefix length. */
  networks: Record<string, string[]>
}

/** Interfaces without neighbors take every packet, so a ping needs no route. */
const isPointToPoint = (name: string) => /^(pppoe|sstpc|wg|tun|vtun|vti)\d/.test(name)

/** Whether a static route leads over a gateway. */
function leadsOver(route: StaticRoute, gateway: FailoverGateway) {
  const [via, name] = [gateway.via.trim(), interfaceOf(gateway)]
  // Another next hop on the same interface can be another router.
  const isEnough = gateway.source === 'dhcp-interface' || isPointToPoint(name)
  return (
    route.nextHops.some((hop) => !hop.disabled && (hop.via === via || (isEnough && hop.interface === name))) ||
    route.interfaces.some((path) => !path.disabled && path.via === name) ||
    route.dhcpInterfaces.includes(name)
  )
}

/** The static routes that only the checks of a failover route need, probably.
 * The form can add them. */
export function checkRoutes(route: FailoverRoute, routes: FailoverRoute[], staticRoutes: StaticRoute[]): string[] {
  const isChecked = ({ gateways }: FailoverRoute, { destination }: StaticRoute) =>
    gateways.some(({ targets }) => targets.some(({ address }) => `${address}/32` === destination))
  return staticRoutes
    .filter(
      (own) =>
        isChecked(route, own) &&
        route.gateways.some((gateway) => leadsOver(own, gateway)) &&
        !routes.some((other) => other.destination !== route.destination && isChecked(other, own)),
    )
    .map(({ destination }) => destination)
}

/**
 * The checks that can't work. As long as a gateway isn't in use, the router
 * only reaches what is behind it with a route of its own: the default routes
 * from elsewhere are gone while another gateway answers. A check with TCP even
 * takes the wrong line then, and finds the target.
 */
export function unroutedTargets({ base, destination, gateways, staticRoutes, networks }: CheckedRoute): UnroutedTarget[] {
  const found: UnroutedTarget[] = []
  for (const gateway of gateways) {
    const [via, name] = [gateway.via.trim(), interfaceOf(gateway)]
    const usesDhcp = gateway.source === 'dhcp-interface'
    const isTcp = gateway.type === 'tcp'
    if (!via || !name || gateway.type === 'arp' || (isPointToPoint(name) && !isTcp)) continue
    // DHCP brings a default route, which stays if the failover route is another.
    if (usesDhcp && !destination.endsWith('/0')) continue

    const isNearby = (address: string) => networks[name]?.some((network) => isInIpv4Network(address, network))
    for (const { address, ...options } of gateway.targets) {
      if (address === via || isNearby(address) || options.interface || options.vrf) continue
      const [closest] = staticRoutes
        .filter((route) => route.destination !== destination && isInIpv4Network(address, route.destination))
        .sort((a, b) => Number(b.destination.split('/')[1]) - Number(a.destination.split('/')[1]))
      if (closest && leadsOver(closest, gateway)) continue

      const label = usesDhcp ? `the ${gatewayName(gateway)}` : via
      const isOutside = !usesDhcp && gateway.onlink && !isPointToPoint(name) && !isNearby(via)
      const problem =
        closest?.destination === `${address}/32`
          ? `The static route ${closest.destination} leads ${address} another way than over ${label}. Change it under Static Routes, or check a different address.`
          : found.some(({ target, op }) => op && target === address)
            ? `${address} is reached another way than over ${label}. Check a different address for each gateway.`
            : isOutside &&
              `The router has no static route to ${address} over ${label}, so the check can fail or use another line. Because ${label} is outside of the networks of ${name}, VyOS needs two: one to ${label}/32 over the interface ${name}, and one to ${address}/32 with ${label} as the next hop. Add them under Static Routes.`
      if (problem) {
        found.push({ gateway: label, target: address, problem })
        continue
      }
      const route = [...base, 'static', 'route', `${address}/32`]
      const op: ConfigOp = usesDhcp
        ? { op: 'set', path: [...route, 'dhcp-interface'], value: name, additive: true }
        : isPointToPoint(name)
          ? { op: 'set', path: [...route, 'interface', name] }
          : { op: 'set', path: [...route, 'next-hop', via, 'interface'], value: name }
      found.push({ gateway: label, target: address, op })
    }
  }
  return found
}

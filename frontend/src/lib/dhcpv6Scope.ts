import { parsePlaces, placeOf } from './dhcpScope'
import { isInIpv6Network } from './ipv6'
import { parseDhcpv6Networks, parseDhcpv6Server, type Dhcpv6Network } from './serviceDhcpv6ServerForm'

const ownerOf = (vrf: string) => (vrf ? `of VRF ${vrf}` : 'of the router itself')

/** The interfaces that are chosen for a network or its subnets. Only devices
 * there can ask the server directly. VyOS rejects more than one, see
 * `dhcpv6NetworkProblems`. */
export const interfacesOf = ({ interface: own, subnets }: Dhcpv6Network) =>
  [...new Set([own, ...subnets.map((subnet) => subnet.interface)])].filter(Boolean)

/** Why VyOS would reject the interfaces of the networks. */
export const dhcpv6NetworkProblems = (networks: Dhcpv6Network[]) =>
  networks
    .filter((network) => !network.disabled && interfacesOf(network).length > 1)
    .map(
      (network) =>
        `The network ${network.name} has several interfaces: ${interfacesOf(network).join(', ')}. All its subnets share one, so each interface needs a network of its own.`,
    )

const isDefault = (route: string) => route.endsWith('/0')
const isWithin = (inner: string, outer: string) => {
  const [address, length] = inner.split('/')
  return isInIpv6Network(address, outer) && Number(length) >= Number(outer.split('/')[1])
}

/** The prefixes that devices can get and that none of the static `routes` is for. */
function prefixesWithoutRoute(networks: Dhcpv6Network[], routes: string[]): string[] {
  const subnets = networks.flatMap((network) => network.subnets)
  const all = [
    ...subnets.flatMap(({ delegations }) => delegations.map(({ prefix, prefixLength }) => `${prefix}/${prefixLength}`)),
    ...subnets.flatMap(({ reservations }) => reservations.filter(({ disabled }) => !disabled).flatMap(({ prefixes }) => prefixes)),
  ].filter((prefix) => !routes.some((route) => isWithin(route, prefix) || (!isDefault(route) && isWithin(prefix, route))))
  return [...new Set(all)].filter((prefix) => !all.some((other) => other !== prefix && isWithin(prefix, other)))
}

const MAX_NAMED = 5
function listOf(names: string[]) {
  const rest = names.length - MAX_NAMED
  return new Intl.ListFormat('en').format([...names.slice(0, MAX_NAMED), ...(rest > 0 ? [`${rest} more`] : [])])
}

/** What doesn't work although VyOS accepts it. Unlike for DHCP, an address that
 * exists twice is no problem: the server goes by the interface. `servers` has
 * the server of each VRF by its name, and that of the router itself under ''.
 * `routes` are the static ones of the VRF. */
export function dhcpv6ScopeWarnings(
  vrf: string,
  servers: Record<string, unknown>,
  interfaces: unknown,
  routes: string[] = [],
): string[] {
  const isRunning = (name: string) => {
    const { enabled, disabled } = parseDhcpv6Server(servers[name])
    return enabled && !disabled
  }
  const isEverywhere = (name: string) => parseDhcpv6Server(servers[name]).listenInterfaces.length === 0
  if (!isRunning(vrf)) return []

  const { listenInterfaces, disableRouteAutoinstall } = parseDhcpv6Server(servers[vrf])
  const networks = parseDhcpv6Networks(servers[vrf]).filter(({ disabled }) => !disabled)
  const places = parsePlaces(interfaces, 'ipv6')
  const others = Object.keys(servers).filter((name) => name !== vrf && isRunning(name))

  const unserved = networks.flatMap((network) => {
    const chosen = interfacesOf(network)
    const near = network.subnets
      // Without anything to give, a subnet is only there because VyOS needs one with an interface.
      .filter(({ ranges, reservations, delegations }) => ranges.length + reservations.length + delegations.length > 0)
      .map(({ name }) =>
        places
          .filter((place) => place.vrf === vrf && !place.disabled)
          .filter(({ addresses }) => addresses.some((address) => isInIpv6Network(address, name)))
          .map((place) => ({ name: place.name, covers: place.networks.some((network) => isWithin(name, network)) })),
      )
      .filter((places) => !places.some(({ name }) => chosen.includes(name)))
      // An address such as a /128 has no devices of the subnet around it.
      .map((places) => (places.some(({ covers }) => covers) ? places.filter(({ covers }) => covers) : places))
      .map((places) => places.map(({ name }) => name))
    const names = [...new Set(near.flat())]
    const shared = names.filter((name) => near.every((names) => names.length === 0 || names.includes(name)))
    if (names.length === 0) return []
    const missed = `devices directly on ${listOf(names)} get no addresses from it`
    if (chosen.length > 0) {
      return `The interface of the network ${network.name} is ${chosen.join(', ')}, so ${missed}. Each interface needs a network of its own.`
    }
    return shared.length === 0
      ? `The network ${network.name} has no interface, so ${missed}. Each interface needs a network of its own, with the interface chosen on its page.`
      : `The network ${network.name} has no interface, so ${missed}. Choose ${new Intl.ListFormat('en', { type: 'disjunction' }).format(shared)} on its page.`
  })
  const used = networks.flatMap(interfacesOf)
  const outside = places
    .filter((place) => place.vrf !== vrf && used.includes(place.name) && isRunning(place.vrf))
    .map(
      (place) =>
        `${place.name} is ${placeOf(place.vrf)}, where the DHCPv6 server ${ownerOf(place.vrf)} runs. This server gives out addresses there too.`,
    )
  const unheard = networks.flatMap((network) =>
    interfacesOf(network)
      .filter((name) => listenInterfaces.length > 0 && !listenInterfaces.includes(name))
      .map((name) => `${name} of the network ${network.name} is not one of the listen interfaces, so devices there get no answer.`),
  )
  const unreachable = vrf && !disableRouteAutoinstall ? prefixesWithoutRoute(networks, routes) : []

  return [
    ...unserved,
    ...outside,
    ...unheard,
    ...(others.length > 0 && listenInterfaces.length === 0
      ? [
          'This server also answers the devices of the other DHCPv6 servers of this router, without an address for them. That can delay them. Choose its listen interfaces in the settings.',
        ]
      : []),
    ...others
      .filter(isEverywhere)
      .map(
        (name) =>
          `The DHCPv6 server ${ownerOf(name)} also answers devices here, without an address for them. That can delay them. Choose its listen interfaces.`,
      ),
    ...(unreachable.length > 0
      ? [
          `VyOS adds the routes to delegated prefixes outside of the VRF, so nothing in the VRF reaches the networks behind ${listOf(unreachable)}. Reserve the prefixes, and add a static route for each in this VRF. If they are reachable in another way, turn on Don't add routes for delegated prefixes in the settings.`,
        ]
      : []),
  ]
}

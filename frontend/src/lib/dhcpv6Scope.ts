import { parsePlaces, placeOf } from './dhcpScope'
import { isInIpv6Network } from './ipv6'
import { parseDhcpv6Networks, parseDhcpv6Server, type Dhcpv6Network } from './serviceDhcpv6ServerForm'

const ownerOf = (vrf: string) => (vrf ? `of VRF ${vrf}` : 'of the router itself')

/** The interfaces that devices of a network are on. Only these can ask the
 * server directly. */
export const interfacesOf = ({ interface: own, subnets }: Dhcpv6Network) =>
  [...new Set([own, ...subnets.map((subnet) => subnet.interface)])].filter(Boolean)

/** What doesn't work although VyOS accepts it. Unlike for DHCP, an address that
 * exists twice is no problem: the server goes by the interface. `servers` has
 * the server of each VRF by its name, and that of the router itself under ''. */
export function dhcpv6ScopeWarnings(vrf: string, servers: Record<string, unknown>, interfaces: unknown): string[] {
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

  const withoutInterface = networks.flatMap((network) => {
    if (interfacesOf(network).length > 0) return []
    const near = places.filter(
      (place) =>
        place.vrf === vrf &&
        place.addresses.some((address) => network.subnets.some((subnet) => isInIpv6Network(address, subnet.name))),
    )
    if (near.length === 0) return []
    const names = near.map(({ name }) => name).join(' or ')
    return `Devices in the network ${network.name} get no addresses, because it has no interface. Choose ${names} on its page.`
  })
  const used = [...new Set([...listenInterfaces, ...networks.flatMap(interfacesOf)])]
  const outside = places
    .filter((place) => place.vrf !== vrf && used.includes(place.name))
    .map((place) => `${place.name} is ${placeOf(place.vrf)}, but this server ${ownerOf(vrf)} gives out addresses there.`)
  const unheard = networks.flatMap((network) =>
    interfacesOf(network)
      .filter((name) => listenInterfaces.length > 0 && !listenInterfaces.includes(name))
      .map((name) => `${name} of the network ${network.name} is not one of the listen interfaces, so devices there get no answer.`),
  )
  const isDelegating = networks.some(({ subnets }) =>
    subnets.some(({ delegations, reservations }) => delegations.length > 0 || reservations.some(({ prefixes }) => prefixes.length > 0)),
  )

  return [
    ...withoutInterface,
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
    ...(vrf && isDelegating && !disableRouteAutoinstall
      ? [
          'VyOS adds the routes to delegated prefixes outside of the VRF, so nothing in the VRF reaches the networks behind them. Reserve the prefixes, and add a static route for each in this VRF.',
        ]
      : []),
  ]
}

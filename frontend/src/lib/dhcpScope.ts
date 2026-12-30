import { asArray, asString, child, isFlagPresent } from './configTree'
import { parseInterfaceNames } from './interfaceParse'
import { isInIpv4Network } from './ipv4'
import { parseDhcpNetworks, parseDhcpServer } from './serviceDhcpServerForm'

export interface Place {
  name: string
  /** Empty if it is in none. */
  vrf: string
  /** Those of the wanted family that are set, without their length. */
  addresses: string[]
  /** The same with their length. */
  networks: string[]
  usesDhcp: boolean
  /** The interface itself, or the one that it is a VLAN of. The servers leave its
   * addresses alone. */
  disabled: boolean
}

export function parsePlaces(interfaces: unknown, family: 'ipv4' | 'ipv6'): Place[] {
  return parseInterfaceNames(interfaces).map(({ name, path }) => {
    const nodes = path.slice(1).map((_, i) => path.slice(1, i + 2).reduce(child, interfaces))
    const node = nodes.at(-1)
    const addresses = asArray(child(node, 'address'))
    const networks = addresses.filter((address) => address.includes(family === 'ipv4' ? '.' : ':'))
    return {
      name,
      vrf: asString(child(node, 'vrf')) ?? '',
      addresses: networks.map((address) => address.split('/')[0]),
      networks,
      usesDhcp: addresses.includes('dhcp'),
      disabled: nodes.some((node) => isFlagPresent(node, 'disable')),
    }
  })
}

export const placeOf = (vrf: string) => (vrf ? `in VRF ${vrf}` : 'in no VRF')

/** Whether a DHCP server takes `address` for itself on the interfaces of its VRF. */
function takes(server: unknown, own: Place[], address: string): boolean {
  const { enabled, disabled, listenInterfaces, listenAddresses } = parseDhcpServer(server)
  if (!enabled || disabled) return false
  if (listenAddresses.length > 0) return listenAddresses.includes(address)
  const places = own.filter(({ addresses }) => addresses.includes(address))
  return places.some(({ name }) => listenInterfaces.length === 0 || listenInterfaces.includes(name))
}

/** Why devices would get no addresses although VyOS accepts the DHCP server: it
 * doesn't look at the VRFs of the interfaces. `servers` has the server of each
 * VRF by its name, and that of the router itself under ''. */
export function dhcpScopeWarnings(vrf: string, servers: Record<string, unknown>, interfaces: unknown): string[] {
  const { enabled, disabled, listenInterfaces, listenAddresses } = parseDhcpServer(servers[vrf])
  if (!enabled || disabled || listenAddresses.length > 0) return []

  const all = parsePlaces(interfaces, 'ipv4')
  const own = all.filter((place) => place.vrf === vrf)
  const others = all.filter((place) => place.vrf !== vrf && !place.disabled)
  const subnets = parseDhcpNetworks(servers[vrf])
    .filter((network) => !network.disabled)
    .flatMap((network) => network.subnets)
  const servedOf = ({ addresses }: Place) =>
    addresses.filter((address) => subnets.some(({ name }) => isInIpv4Network(address, name)))

  const outside = others.filter(({ name }) => listenInterfaces.includes(name))
  if (outside.length > 0) {
    return outside.map((place) => `${place.name} is ${placeOf(place.vrf)}, so this server gives out no addresses there.`)
  }

  const connected = own.filter((place) => servedOf(place).length > 0)
  if (connected.length === 0) {
    const elsewhere = others.filter((place) => servedOf(place).length > 0)
    if (elsewhere.length === 0 || own.some(({ usesDhcp }) => usesDhcp)) return []
    const names = elsewhere.map((place) => `${place.name} ${placeOf(place.vrf)}`).join(', ')
    return [`Only ${names} has an address in these networks. This server needs an interface ${placeOf(vrf)} with one.`]
  }

  const served = connected
    .filter(({ name }) => listenInterfaces.length === 0 || listenInterfaces.includes(name))
    .flatMap(servedOf)
  return [...new Set(served)].flatMap((address) => {
    const twins = others.filter(({ addresses }) => addresses.includes(address))
    // Two VRFs don't disturb each other, but the router itself is in the way of each.
    const rival = twins.find(
      (twin) =>
        (!vrf || !twin.vrf) &&
        takes(
          servers[twin.vrf],
          others.filter((place) => place.vrf === twin.vrf),
          address,
        ),
    )
    if (rival) {
      const owner = rival.vrf ? `of VRF ${rival.vrf}` : 'of the router itself'
      return `The DHCP server ${owner} also answers at ${address}, on ${rival.name}. Only one of the two can: use another address in one of the places, or let that server answer on other interfaces only.`
    }
    if (twins.length === 0 || listenInterfaces.length > 0) return []
    return `${twins[0].name} ${placeOf(twins[0].vrf)} has the address ${address} too, and the server can answer there instead. Choose the right interfaces in the settings, under Where the server answers.`
  })
}

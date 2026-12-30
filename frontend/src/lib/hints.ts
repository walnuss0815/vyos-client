import { describeContainerState } from './containerState'
import { isWornOut } from './diskState'
import { liveBondState, type BondState } from './interfaceState'
import type { OspfVersion } from './ospfForm'
import { bgpStatus, ospfStatus } from './routingNeighborState'
import { compareNames } from './sortable'
import type { TunnelState } from './vpnTunnelState'
import type { BgpNeighborState, ContainerState, Disk, NetworkInterface, OspfNeighbor } from './vyosApi'

/** Something on the router that needs attention. The rules for what is a
 * problem are those of the page that it links to. */
export interface Hint {
  /** Also identifies the hint, so nothing in it may change all the time. */
  text: string
  to: string
  /** The color of the state on its page. */
  severity: 'red' | 'yellow'
}

export function sortHints(hints: Hint[]): Hint[] {
  // OSPF can have several neighbors without a name on one interface.
  const different = [...new Map(hints.map((hint) => [hint.text, hint])).values()]
  return different.sort(
    (a, b) => Number(b.severity === 'red') - Number(a.severity === 'red') || compareNames(a.text, b.text),
  )
}

export function containerHints(names: string[], stateOf: (name: string) => ContainerState | 'missing' | undefined): Hint[] {
  return names.flatMap((name) => {
    const state = stateOf(name)
    if (!state) return []
    const { label, color } = describeContainerState(state)
    if (color !== 'red' && color !== 'yellow') return []
    const to = `/container/containers/${encodeURIComponent(name)}`
    return [{ text: `Container ${name} is ${label.toLowerCase()}`, to, severity: color }]
  })
}

export function tunnelHints(names: string[], stateOf: (name: string) => TunnelState | undefined): Hint[] {
  return names.flatMap((name): Hint[] => {
    const state = stateOf(name)
    const to = `/vpn/ipsec-site-to-site/${encodeURIComponent(name)}`
    if (state === 'down') return [{ text: `VPN tunnel ${name} is down`, to, severity: 'red' }]
    if (state === 'partlyDown') return [{ text: `VPN tunnel ${name} is only partly connected`, to, severity: 'yellow' }]
    return []
  })
}

export function bgpHints(names: string[], stateOf: (name: string) => BgpNeighborState | undefined): Hint[] {
  return names.flatMap((name): Hint[] => {
    const neighbor = stateOf(name)
    if (!neighbor || bgpStatus(neighbor) !== 'connecting') return []
    return [{ text: `BGP neighbor ${name} is not connected`, to: '/protocols/bgp/neighbors', severity: 'yellow' }]
  })
}

/** The same for the neighbors in VRFs. The answer of the router has them too. */
export const vrfBgpHints = (neighbors: BgpNeighborState[]): Hint[] =>
  neighbors
    .filter((neighbor) => neighbor.vrf && bgpStatus(neighbor) === 'connecting')
    .map(({ name, vrf }) => ({
      text: `BGP neighbor ${name} in VRF ${vrf} is not connected`,
      to: `/protocols/bgp/neighbors?vrf=${encodeURIComponent(vrf)}`,
      severity: 'yellow',
    }))

export function ospfHints(version: OspfVersion, neighbors: OspfNeighbor[]): Hint[] {
  const protocol = version === 'ospf' ? 'OSPF' : 'OSPFv3'
  return neighbors
    .filter((neighbor) => ospfStatus(neighbor) === 'connecting')
    .map(({ routerId, interface: iface }) => ({
      text: `${protocol} neighbor ${routerId ? `${routerId} ` : ''}on ${iface} is not fully connected`,
      to: `/protocols/${version}`,
      severity: 'yellow',
    }))
}

const BOND_PROBLEMS: Partial<Record<BondState, Pick<Hint, 'text' | 'severity'>>> = {
  down: { text: 'is down', severity: 'red' },
  noPartner: { text: 'has no partner', severity: 'yellow' },
  partly: { text: 'is only partly working', severity: 'yellow' },
}

/** A blocked bridge port is no problem: spanning tree does that to a spare
 * path. */
export function bondHints(interfaces: NetworkInterface[]): Hint[] {
  return interfaces.flatMap((iface): Hint[] => {
    const state = liveBondState(iface, interfaces)
    const problem = state && BOND_PROBLEMS[state]
    return problem ? [{ ...problem, text: `Bond ${iface.name} ${problem.text}`, to: '/interfaces/bonding' }] : []
  })
}

export function diskHints(disks: Disk[]): Hint[] {
  const to = '/system/hardware'
  return disks.flatMap((disk): Hint[] => {
    if (disk.health === 'failed') return [{ text: `Disk ${disk.name} is failing`, to, severity: 'red' }]
    if (isWornOut(disk)) {
      return [{ text: `Disk ${disk.name} has used ${disk.percentageUsed}% of its life`, to, severity: 'yellow' }]
    }
    return []
  })
}

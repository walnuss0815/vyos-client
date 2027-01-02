import { compareNames } from './sortable'
import type { NetworkInterface } from './vyosApi'

/** "down", "noPartner" and "unused" are a problem. "waiting" isn't: that
 * member takes over when the active one fails. */
export type BondMemberState =
  | 'active'
  | 'waiting'
  | 'down'
  | 'noPartner'
  | 'unused'
  | 'negotiating'
  | 'checking'
  | 'disabled'
  | 'unknown'

/** The state of a member of a bond with this mode. */
export function bondMemberState(mode: string, { adminState, bondPort }: NetworkInterface): BondMemberState {
  if (!bondPort) return 'unknown'
  const { state, link, partner } = bondPort
  if (adminState === 'down') return 'disabled'
  if (link === 'down') return 'down'
  if (['going_down', 'going_back'].includes(link)) return 'checking'
  if (mode === '802.3ad') {
    // Without a partner, the link and the bond still say "up".
    if (partner === 'none') return 'noPartner'
    if (partner === 'negotiating') return 'negotiating'
    if (partner !== 'ready') return 'unknown'
    // Such as with the ports on two switches that don't work together.
    if (state === 'backup') return 'unused'
  }
  if (state === 'active') return 'active'
  return state === 'backup' && mode === 'active-backup' ? 'waiting' : 'unknown'
}

export type BondState = 'working' | 'partly' | 'noPartner' | 'down'

/** The state of a bond with these members, or undefined if there is nothing
 * certain to say. */
export function bondState({ adminState, operState }: NetworkInterface, members: BondMemberState[]): BondState | undefined {
  if (adminState === 'down') return
  // With LACP, a bond says "up" even if it can't use any member.
  if (operState === 'down' || (members.length > 0 && members.every((state) => state === 'down'))) return 'down'
  if (!members.includes('active')) return members.includes('noPartner') ? 'noPartner' : undefined
  if (members.some((state) => ['down', 'noPartner', 'unused'].includes(state))) return 'partly'
  if (members.every((state) => state === 'active' || state === 'waiting')) return 'working'
}

/** The members of a bond, out of all interfaces. */
export const bondMembers = (name: string, interfaces: NetworkInterface[]) =>
  interfaces.filter(({ bondPort }) => bondPort?.bond === name).sort((a, b) => compareNames(a.name, b.name))

/** The state of an interface if it is a bond, with its members out of all
 * interfaces. */
export function liveBondState(iface: NetworkInterface, interfaces: NetworkInterface[]): BondState | undefined {
  const { bond, name } = iface
  if (!bond) return
  return bondState(
    iface,
    bondMembers(name, interfaces).map((member) => bondMemberState(bond.mode, member)),
  )
}

/** The state of a port of a bridge as the kernel calls it, or "switchedOff".
 * "disabled" means that it has no link. */
export const bridgePortState = ({ adminState, bridgePort }: NetworkInterface) =>
  adminState === 'down' ? 'switchedOff' : bridgePort?.state

/** Whether an interface is up, as far as this router can tell: a tunnel says
 * "unknown", and is up even if the other side doesn't answer. */
export const isUp = ({ adminState, operState }: NetworkInterface) =>
  adminState === 'up' && !['down', 'lowerlayerdown'].includes(operState)

/** What the live state shows for an interface, such as "Up" in green. A tunnel
 * says "unknown": it shows "Up" in gray, as nothing tells if the other side
 * answers. A mobile connection never says "up" either: it is connected if it
 * has a global address, like on its own page. */
export function describeInterfaceState({ name, adminState, operState, addresses }: NetworkInterface) {
  if (adminState === 'down') return { label: 'Disabled', color: 'gray' }
  if (operState === 'down' || operState === 'lowerlayerdown') return { label: 'Down', color: 'red' }
  if (/^wwan\d/.test(name)) {
    return addresses.some(({ scope }) => scope === 'global')
      ? { label: 'Up', color: 'green' }
      : { label: 'Not connected', color: 'red' }
  }
  if (operState === 'up') return { label: 'Up', color: 'green' }
  const label = operState === 'unknown' ? 'Up' : operState.charAt(0).toUpperCase() + operState.slice(1)
  return { label, color: 'gray' }
}

/** The errors of an interface since it came up, in both directions. */
export const errorCount = ({ rxErrors = 0, txErrors = 0 }: NetworkInterface) => rxErrors + txErrors

/** Such as "23 h", rounded down. */
export function formatValidity(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  if (minutes < 1) return 'few seconds'
  if (minutes < 120) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`
}

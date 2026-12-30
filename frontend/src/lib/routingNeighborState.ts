import type { BgpNeighborState, OspfNeighbor } from './vyosApi'

/** What to know before something is deleted that has neighbors, such as "other
 * OSPF routers". */
export const neighborLossWarning = (routers: string) =>
  `The routes from ${routers} are gone. You can lose access to this app, and networks behind this router can become unreachable.`

/** The same before settings change that both sides need. `place` is where the
 * neighbors are, such as an interface. */
export const settingsLossWarning = (place: string) =>
  `The neighbors on ${place} are lost until they have the same settings, and with them their routes. If you reach this app through them, change the other side first.`

const BGP_CONNECTING = ['Idle', 'Connect', 'Active', 'OpenSent', 'OpenConfirm']
const OSPF_CONNECTING = ['Down', 'Attempt', 'Init', '2-Way', 'ExStart', 'Exchange', 'Loading']

/** What the state of a BGP neighbor means. "connecting" is a problem if it
 * lasts. */
export function bgpStatus({ state, shutDown }: BgpNeighborState): 'shutDown' | 'established' | 'connecting' | 'unknown' {
  if (shutDown) return 'shutDown'
  if (state === 'Established') return 'established'
  return BGP_CONNECTING.includes(state) ? 'connecting' : 'unknown'
}

/** The same for OSPF and OSPFv3. */
export function ospfStatus({ state, role }: OspfNeighbor): 'full' | 'twoWay' | 'connecting' | 'unknown' {
  if (state === 'Full') return 'full'
  // Only the DR and the BDR of a link exchange routes with everyone.
  if (state === '2-Way' && role === 'DROther') return 'twoWay'
  return OSPF_CONNECTING.includes(state) ? 'connecting' : 'unknown'
}

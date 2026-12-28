import type { BgpNeighborState, OspfNeighbor } from './vyosApi'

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

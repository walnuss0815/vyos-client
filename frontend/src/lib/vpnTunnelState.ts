import type { Peer, PeerTunnel } from './vpnPeerForm'
import type { IpsecTunnel } from './vyosApi'

/** "partlyDown" and "down" are a problem, because this router should have
 * connected. "partlyWaiting" and "waiting" are normal: it waits for traffic
 * or for the other side. */
export type TunnelState = 'connected' | 'partlyDown' | 'partlyWaiting' | 'down' | 'waiting' | 'unknown'

export interface TunnelStatus {
  /** The number of the tunnel, or the VTI interface. */
  label: string
  networks: string
  /** Undefined if there is nothing to say for now. */
  state?: TunnelState
  upFor?: string
  received?: string
  sent?: string
}

export const describeNetworks = ({ localPrefixes, remotePrefixes }: Pick<PeerTunnel, 'localPrefixes' | 'remotePrefixes'>) =>
  `${localPrefixes.join(', ') || 'router'} ↔ ${remotePrefixes.join(', ') || 'peer'}`

/** The tunnels that VyOS sets up for a peer, with the names it gives them:
 * see peer.j2 in vyos-1x. The VTI interface only has a tunnel of its own if
 * the peer has no others, not even disabled ones. */
export function activeTunnels(peer: Peer) {
  if (peer.disabled) return []
  const prefix = peer.name.replaceAll('@', '').replace(/[.:]/g, '-')
  if (peer.tunnels.length > 0) {
    return peer.tunnels
      .filter((tunnel) => !tunnel.disabled)
      .map((tunnel) => ({
        name: `${prefix}-tunnel-${tunnel.number}`,
        label: tunnel.number,
        networks: describeNetworks(tunnel),
      }))
  }
  if (!peer.vtiInterface) return []
  const { vtiLocalPrefixes, vtiRemotePrefixes } = peer
  const networks = `${vtiLocalPrefixes.join(', ') || 'all'} ↔ ${vtiRemotePrefixes.join(', ') || 'all'}`
  return [{ name: `${prefix}-vti`, label: peer.vtiInterface, networks }]
}

/** Whether this router connects by itself. VyOS never does so for names with
 * an @ in front, and can't without an address. */
function connectsItself({ name, connectionType, remoteAddresses }: Peer) {
  return (
    ['', 'initiate'].includes(connectionType) &&
    !name.startsWith('@') &&
    remoteAddresses.length > 0 &&
    !remoteAddresses.includes('any')
  )
}

/** The state of each active tunnel. With `isCurrent` false, the answer is an
 * old one, which only says what was connected. */
export function tunnelStatuses(peer: Peer, answer: IpsecTunnel[], isCurrent: boolean): TunnelStatus[] {
  function stateOf(tunnel: IpsecTunnel | undefined): TunnelState | undefined {
    if (tunnel?.state === 'up') return 'connected'
    if (!isCurrent) return
    if (tunnel?.state !== 'down') return 'unknown'
    return connectsItself(peer) ? 'down' : 'waiting'
  }

  return activeTunnels(peer).map(({ name, ...tunnel }) => {
    const live = answer.find((candidate) => candidate.name === name)
    return { ...tunnel, state: stateOf(live), upFor: live?.upFor, received: live?.received, sent: live?.sent }
  })
}

/** The state of a peer with these tunnels. */
export function peerState(tunnels: TunnelStatus[]): TunnelState | undefined {
  const states = new Set(tunnels.map((tunnel) => tunnel.state))
  if (states.size === 1) return tunnels[0].state
  if (states.has(undefined)) return
  if (states.has('connected') && states.has('down')) return 'partlyDown'
  if (states.has('connected') && states.has('waiting')) return 'partlyWaiting'
  return states.size > 0 ? 'unknown' : undefined
}

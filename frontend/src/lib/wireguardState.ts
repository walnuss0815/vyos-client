import type { WireguardPeer } from './wireguardForm'
import type { WireguardPeerStatus } from './vyosApi'

/** WireGuard only notices a lost connection when there is traffic, so "idle"
 * and "never" are normal. "down" is a problem, because this router keeps
 * trying to reach the peer. */
export type WireguardPeerState = 'connected' | 'idle' | 'never' | 'down'

/** Peers with traffic renew their keys every two minutes. */
const CONNECTED_SECONDS = 180

export function wireguardPeerState(
  { endpoint, keepalive }: Pick<WireguardPeer, 'endpoint' | 'keepalive'>,
  { lastHandshakeSeconds: age }: WireguardPeerStatus,
): WireguardPeerState {
  if (age !== undefined && age <= CONNECTED_SECONDS) return 'connected'
  // The keys are only renewed with the next keepalive after two minutes.
  const isLate = age === undefined || age > CONNECTED_SECONDS + Number(keepalive)
  if (endpoint && keepalive && isLate) return 'down'
  return age === undefined ? 'never' : 'idle'
}

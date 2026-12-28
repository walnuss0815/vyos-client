import { useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { parseInterfaces } from '../lib/interfaceParse'
import { getWireguardStatus, type WireguardPeerStatus } from '../lib/vyosApi'
import { parseAllPeers, wireguardFormat } from '../lib/wireguardForm'
import { wireguardPeerState, type WireguardPeerState } from '../lib/wireguardState'
import { useLiveState } from './useLiveState'
import { useQueuedConfig } from './useQueuedConfig'

const queryKey = ['wireguard-status']

export type LivePeer = WireguardPeerStatus & { state: WireguardPeerState }

/** The live state of the WireGuard interfaces and their peers. */
export function useWireguardStates() {
  const queryClient = useQueryClient()
  const config = useQueuedConfig('interfaces')
  const committed = config.data?.data
  const { interfaces, peers } = useMemo(
    () => ({
      interfaces: parseInterfaces(committed, 'wireguard', wireguardFormat.parse),
      peers: parseAllPeers(committed),
    }),
    [committed],
  )
  const query = useLiveState({ queryKey, queryFn: getWireguardStatus, enabled: interfaces.length > 0 })
  const { data, isError, isFetching } = query
  // After a commit, the last answer doesn't know a new peer or key yet.
  const isOutdated = isFetching && queryClient.getQueryState(queryKey)?.isInvalidated

  const statusOf = (iface: string) => data?.interfaces.find(({ name }) => name === iface)

  /** Undefined if there is nothing to say: the peer or its interface is
   * disabled or only queued, or its state isn't known. */
  function peerOf(iface: string, name: string): LivePeer | undefined {
    const peer = peers.find((other) => other.iface === iface && other.name === name)
    if (!peer || peer.disabled || interfaces.find((other) => other.name === iface)?.disabled) return
    const status = statusOf(iface)?.peers.find(({ publicKey }) => publicKey === peer.publicKey)
    if (!status) return
    const state = wireguardPeerState(peer, status)
    // An old answer only says what was connected.
    return (isError || isOutdated) && state !== 'connected' ? undefined : { ...status, state }
  }

  return {
    config,
    query,
    /** On the router, without what is queued. */
    peers,
    peerOf,
    /** The public key on the router now. */
    publicKeyOf: (iface: string) => (isOutdated ? undefined : statusOf(iface)?.publicKey) || undefined,
  }
}

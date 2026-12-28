import { useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { parsePeers } from '../lib/vpnPeerForm'
import { activeTunnels, peerState, tunnelStatuses, type TunnelStatus } from '../lib/vpnTunnelState'
import { getIpsecTunnels } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'
import { useQueuedConfig } from './useQueuedConfig'

const queryKey = ['ipsec-tunnels']

/** The live state of the site-to-site tunnels. Peers that are disabled or
 * only queued have none. */
export function useIpsecTunnels() {
  const queryClient = useQueryClient()
  const config = useQueuedConfig('vpn')
  const committed = config.data?.data
  const peers = useMemo(() => parsePeers(committed), [committed])
  const query = useLiveState({
    queryKey,
    queryFn: getIpsecTunnels,
    enabled: peers.some((peer) => activeTunnels(peer).length > 0),
  })
  const { data, isError, isFetching } = query
  // After a commit, the last answer doesn't fit the configuration yet.
  const isOutdated = isFetching && queryClient.getQueryState(queryKey)?.isInvalidated

  function tunnelsOf(name: string): TunnelStatus[] {
    const peer = peers.find((candidate) => candidate.name === name)
    return peer ? tunnelStatuses(peer, data?.tunnels ?? [], data !== undefined && !isError && !isOutdated) : []
  }

  return {
    names: peers.map(({ name }) => name),
    tunnelsOf,
    stateOf: (name: string) => peerState(tunnelsOf(name)),
    config,
    query,
    isOutdated,
  }
}

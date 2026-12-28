import { useQueryClient } from '@tanstack/react-query'
import { parseBgp, parseBgpPeers } from '../lib/bgpForm'
import { ipv6ToInt } from '../lib/ipv6'
import { getBgpNeighbors, type BgpNeighborState } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'
import { useQueuedConfig } from './useQueuedConfig'

const queryKey = ['bgp-neighbors']

// FRR shortens IPv6 addresses, the configuration has them as they were typed.
const toKey = (name: string) => ipv6ToInt(name) ?? name

/** The live state of the BGP neighbors in the default VRF. */
export function useBgpNeighborStates() {
  const queryClient = useQueryClient()
  const config = useQueuedConfig('protocols')
  const committed = config.data?.data
  const names = parseBgpPeers(committed, 'neighbor').map(({ name }) => name)
  const configured = new Set(names.map(toKey))
  const query = useLiveState({
    queryKey,
    queryFn: getBgpNeighbors,
    enabled: parseBgp(committed).enabled,
  })
  const { data, isError, isFetching } = query
  // After a commit, the last answer can still have a deleted neighbor.
  const isOutdated = isFetching && queryClient.getQueryState(queryKey)?.isInvalidated

  /** Undefined if there is nothing to say, such as for a neighbor that is
   * only queued. */
  function stateOf(name: string): BgpNeighborState | undefined {
    if (!configured.has(toKey(name))) return
    return data?.neighbors.find((neighbor) => toKey(neighbor.name) === toKey(name))
  }

  /** Neighbors without a configuration of their own, from a listen range. */
  const others =
    isError || isOutdated ? [] : (data?.neighbors.filter((neighbor) => !configured.has(toKey(neighbor.name))) ?? [])

  return { names, stateOf, others, isError, config, query, isOutdated }
}

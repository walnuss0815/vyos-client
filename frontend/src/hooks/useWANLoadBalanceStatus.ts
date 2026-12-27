import { getWANLoadBalanceStatus } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The live state of the WAN interfaces. VyOS only has one while WAN load
 * balancing is on, so `enabled` tells whether it is. */
export function useWANLoadBalanceStatus(enabled: boolean) {
  return useLiveState({
    queryKey: ['load-balancing-status', 'wan'],
    queryFn: getWANLoadBalanceStatus,
    select: (res) => res.interfaces,
    enabled,
    refetchInterval: false,
  })
}

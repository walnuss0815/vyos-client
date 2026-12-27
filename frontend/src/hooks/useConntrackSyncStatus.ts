import { getConntrackSyncStatus } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The live status of conntrack-sync. VyOS only has one while the service is
 * on, so `enabled` tells whether it is. */
export function useConntrackSyncStatus(enabled: boolean) {
  return useLiveState({
    queryKey: ['ha-status', 'conntrack-sync'],
    queryFn: getConntrackSyncStatus,
    enabled,
    refetchInterval: false,
  })
}

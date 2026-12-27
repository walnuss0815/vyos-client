import { useQuery } from '@tanstack/react-query'
import { getConntrackSyncStatus } from '../lib/vyosApi'

/** The live status of conntrack-sync. VyOS only has one while the service is
 * on, so `enabled` tells whether it is. */
export function useConntrackSyncStatus(enabled: boolean) {
  return useQuery({
    queryKey: ['ha-status', 'conntrack-sync'],
    queryFn: getConntrackSyncStatus,
    enabled,
  })
}

import { getDHCPLeases } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** Live DHCP leases. Not requested unless `running`: VyOS has none then.
 * Auto-refreshes per the user's shared
 * refresh-settings preference - leases come and go on their own as
 * clients renew/release, unlike system info. */
export function useDHCPLeases(running: boolean) {
  return useLiveState({
    queryKey: ['dhcp-leases'],
    queryFn: getDHCPLeases,
    select: (res) => res.leases,
    enabled: running,
  })
}

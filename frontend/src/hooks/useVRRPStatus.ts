import { getVRRPStatus } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The live state of the VRRP groups, empty while VRRP isn't running. */
export function useVRRPStatus() {
  return useLiveState({
    queryKey: ['ha-status', 'vrrp'],
    queryFn: getVRRPStatus,
    select: (res) => res.groups,
    refetchInterval: false,
  })
}

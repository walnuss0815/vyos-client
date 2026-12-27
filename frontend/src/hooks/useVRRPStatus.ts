import { useQuery } from '@tanstack/react-query'
import { getVRRPStatus } from '../lib/vyosApi'

/** The live state of the VRRP groups, empty while VRRP isn't running. */
export function useVRRPStatus() {
  return useQuery({
    queryKey: ['ha-status', 'vrrp'],
    queryFn: getVRRPStatus,
    select: (res) => res.groups,
  })
}

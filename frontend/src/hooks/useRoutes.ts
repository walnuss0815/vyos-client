import { getRoutes } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** Live IPv4 + IPv6 routing tables of a VRF, or with '' those outside of any
 * VRF. Auto-refreshes per the user's shared refresh-settings preference -
 * routes can change on their own (dynamic routing protocols, link flaps),
 * unlike system info. */
export function useRoutes(vrf: string) {
  return useLiveState({
    queryKey: ['routes', vrf],
    queryFn: () => getRoutes(vrf),
  })
}

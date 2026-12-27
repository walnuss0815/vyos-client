import { getRoutes } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** Live IPv4 + IPv6 routing tables. Auto-refreshes per the user's shared
 * refresh-settings preference - routes can change on their own
 * (dynamic routing protocols, link flaps), unlike system info. */
export function useRoutes() {
  return useLiveState({
    queryKey: ['routes'],
    queryFn: getRoutes,
  })
}

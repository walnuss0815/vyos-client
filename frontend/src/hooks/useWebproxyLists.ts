import { getWebproxyLists } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The categories of websites that the router has downloaded, and when. */
export function useWebproxyLists(enabled = true) {
  return useLiveState({
    queryKey: ['webproxy-lists'],
    queryFn: getWebproxyLists,
    enabled,
    // They change once a week.
    refetchInterval: false,
  })
}

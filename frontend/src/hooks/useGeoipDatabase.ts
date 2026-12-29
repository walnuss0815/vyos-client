import { getGeoipDatabase } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** Whether the router has a country database, and from when. */
export function useGeoipDatabase(enabled = true) {
  return useLiveState({
    queryKey: ['geoip-database'],
    queryFn: getGeoipDatabase,
    enabled,
    // It changes once a week.
    refetchInterval: false,
  })
}

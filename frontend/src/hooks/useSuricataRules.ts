import { getSuricataRules } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** Whether the router has downloaded rules for Suricata, and when. */
export function useSuricataRules(enabled: boolean) {
  return useLiveState({
    queryKey: ['suricata-rules'],
    queryFn: getSuricataRules,
    enabled,
    // They change once a day.
    refetchInterval: false,
  })
}

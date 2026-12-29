import { getInterfaces } from '../lib/vyosApi'
import { LIVE_CHART_REFETCH_MS } from '../store/liveCharts'
import { useLiveState } from './useLiveState'

/** Live interface state (MAC, addresses, link state), shared by the
 * Dashboard preview and the full Interfaces page. Auto-refreshes per
 * the user's shared refresh-settings preference (store/refreshSettings.ts) -
 * this reflects state that changes on its own (link flaps, DHCP
 * renewals), unlike system info (hostname/version).
 *
 * While live charts are on, useLiveChartsRecorder loads the same query more
 * often, so every interfaces table refreshes every 2s too, rather than
 * issuing a second redundant request for the same data. */
export function useInterfaces() {
  return useLiveState({
    queryKey: ['interfaces'],
    queryFn: () => getInterfaces(LIVE_CHART_REFETCH_MS),
    select: (res) => res.interfaces,
  })
}

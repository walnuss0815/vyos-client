import { useEffect } from 'react'
import { LIVE_CHART_REFETCH_MS, useLiveChartsStore } from '../store/liveCharts'
import { useInterfaces } from './useInterfaces'

/** Polls interface counters at the live-chart cadence on every page and
 * feeds them into useLiveChartsStore, so the Dashboard's throughput
 * chart opens pre-filled. Mounted once, in Layout. With "Live charts"
 * off it neither polls nor records. */
export function useThroughputRecorder(): void {
  const enabled = useLiveChartsStore((s) => s.enabled)
  const record = useLiveChartsStore((s) => s.record)
  const { data, dataUpdatedAt } = useInterfaces(enabled ? LIVE_CHART_REFETCH_MS : false)

  useEffect(() => {
    if (enabled && data && dataUpdatedAt > 0) record(data, dataUpdatedAt)
  }, [enabled, data, dataUpdatedAt, record])
}

import { useState } from 'react'

export interface Sample {
  /** `Date.now()`-style epoch milliseconds - not the server's clock,
   * since these are only ever compared against other client-side
   * timestamps (see UsageChart, which only needs relative spacing,
   * not wall-clock accuracy). */
  t: number
  v: number
}

/** Default rolling-window size: 150 samples. At the live chart cadence
 * (2s, LIVE_CHART_REFETCH_MS in store/liveCharts.ts) that's still a
 * 5-minute window (150 * 2s = 300s) - long enough to show a meaningful trend,
 * short enough that the chart doesn't become unreadably dense or hold
 * onto stale history from long ago. The sample count was raised from
 * 60 to 150 when the refetch cadence itself was sped up from 5s to 2s,
 * specifically to keep the *visible history depth* unchanged (a
 * faster-updating chart covering the same 5 minutes, not a shorter
 * window) - a deliberate choice over the alternative of letting the
 * window shrink to 2 minutes. Not persisted anywhere; a page reload or
 * navigating away and back starts a fresh window, matching every other
 * "live" (not historical) operational-data view in this app. Exported
 * so DashboardPage.tsx can derive UsageChart's `windowMs` from the
 * same number, rather than duplicating the "150" magic number in two
 * places. */
export const DEFAULT_MAX_SAMPLES = 150

/**
 * Accumulates a bounded, in-memory time series for one live numeric
 * metric (e.g. CPU load%, memory used%), for feeding into UsageChart.
 *
 * Appends exactly one sample per actual refetch - keyed off the
 * query's own `dataUpdatedAt` timestamp rather than off `value`
 * itself, so a metric that's holding steady (e.g. an idle router's
 * flat 0% load between polls) still advances in time instead of
 * silently freezing the chart with no new points. `value` is read at
 * the moment `dataUpdatedAt` changes; passing `undefined` (loading/
 * error state) skips that tick entirely rather than recording a
 * placeholder zero.
 */
export function useSampleHistory(
  dataUpdatedAt: number,
  value: number | undefined,
  maxSamples: number = DEFAULT_MAX_SAMPLES,
): Sample[] {
  const [history, setHistory] = useState<{ updatedAt: number; samples: Sample[] }>({ updatedAt: 0, samples: [] })

  // During the render, not in an effect: that would first render without the
  // new sample.
  if (dataUpdatedAt !== history.updatedAt) {
    setHistory({
      updatedAt: dataUpdatedAt,
      samples:
        value === undefined
          ? history.samples
          : [...history.samples, { t: dataUpdatedAt, v: value }].slice(-maxSamples),
    })
  }

  return history.samples
}

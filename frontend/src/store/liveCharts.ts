import { create } from 'zustand'
import { DEFAULT_MAX_SAMPLES } from '../hooks/useSampleHistory'
import type { NetworkInterface } from '../lib/vyosApi'

/** Poll cadence for the live charts and the throughput recording -
 * every poll is a real op-mode round trip to the router, so the
 * "Live charts" toggle can turn it off entirely. */
export const LIVE_CHART_REFETCH_MS = 2000

export interface ThroughputSample {
  t: number
  rxBps: number
  txBps: number
}

interface Baseline {
  t: number
  rx: number
  tx: number
}

interface LiveChartsState {
  /** The Dashboard's "Live charts" toggle. */
  enabled: boolean
  /** Rolling bytes/sec history per interface name. */
  throughput: Record<string, ThroughputSample[]>
  /** Each interface's previous counter reading, to diff the next one against. */
  baselines: Record<string, Baseline>
  setEnabled: (enabled: boolean) => void
  /** Adds one poll of cumulative counters for every interface. */
  record: (interfaces: NetworkInterface[], t: number) => void
  clear: () => void
}

/**
 * Throughput history for every interface, recorded app-wide (see
 * useThroughputRecorder, mounted in Layout) so the Dashboard chart
 * opens with whatever was recorded while the app was open on any page.
 * Deliberately in memory only: a reload or a new tab starts empty, and
 * nothing is kept server-side.
 *
 * VyOS only reports cumulative byte counters, so a rate needs two
 * readings: `(bytesNow - bytesPrevious) / secondsElapsed`. A counter
 * that goes backwards (interface recreated, e.g. a PPPoE reconnect) is
 * clamped to 0 rather than plotted as a negative or huge spike.
 */
export const useLiveChartsStore = create<LiveChartsState>((set) => ({
  enabled: true,
  throughput: {},
  baselines: {},
  // Turning off drops the recording: kept, it would later be drawn (and
  // its last value shown as the current rate) as if it were live.
  setEnabled: (enabled) => set(enabled ? { enabled } : { enabled, throughput: {}, baselines: {} }),
  record: (interfaces, t) =>
    set((state) => {
      const throughput = { ...state.throughput }
      const baselines = { ...state.baselines }
      for (const iface of interfaces) {
        if (iface.rxBytes === undefined || iface.txBytes === undefined) continue
        const prev = baselines[iface.name]
        if (prev?.t === t) continue
        baselines[iface.name] = { t, rx: iface.rxBytes, tx: iface.txBytes }
        if (!prev) continue
        const dtSeconds = (t - prev.t) / 1000
        if (dtSeconds <= 0) continue
        const sample = {
          t,
          rxBps: Math.max(0, (iface.rxBytes - prev.rx) / dtSeconds),
          txBps: Math.max(0, (iface.txBytes - prev.tx) / dtSeconds),
        }
        throughput[iface.name] = [...(throughput[iface.name] ?? []), sample].slice(-DEFAULT_MAX_SAMPLES)
      }
      return { throughput, baselines }
    }),
  clear: () => set({ throughput: {}, baselines: {} }),
}))

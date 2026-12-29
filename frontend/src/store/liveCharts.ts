import { create } from 'zustand'
import type { NetworkInterface, SystemResources } from '../lib/vyosApi'

/** Poll cadence for the live charts and the throughput recording -
 * every poll is a real op-mode round trip to the router, so the
 * "Live charts" toggle can turn it off entirely. */
export const LIVE_CHART_REFETCH_MS = 2000

/** The cadence while the browser tab is in the background, and for CPU, memory
 * and storage also on pages other than the Dashboard: they need four op-mode
 * commands, about a second on VyOS 2025.11, and change slowly. */
export const SLOW_REFETCH_MS = 10_000

/** 5 minutes at the live cadence. */
const MAX_SAMPLES = 150

/** What the charts show. */
export const CHART_WINDOW_MS = MAX_SAMPLES * LIVE_CHART_REFETCH_MS

export interface Sample {
  /** In milliseconds since 1970, by the clock of the backend. */
  t: number
  v: number
}

/** In percent. Without a value if VyOS doesn't report it. */
export type Usage<T> = Record<'cpu' | 'memory' | 'storage', T>

const percentOf = (used: number, total: number) => (total > 0 ? (used / total) * 100 : undefined)

export const usageOf = ({ uptime, memory, storage }: SystemResources): Usage<number | undefined> => ({
  cpu: uptime.load1,
  memory: percentOf(memory.usedBytes, memory.totalBytes),
  storage: storage && percentOf(storage.usedBytes, storage.sizeBytes),
})

const NO_USAGE: Usage<Sample[]> = { cpu: [], memory: [], storage: [] }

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
  /** The last 5 minutes of CPU load, memory and storage. */
  usage: Usage<Sample[]>
  setEnabled: (enabled: boolean) => void
  /** Adds one poll of cumulative counters for every interface. */
  record: (interfaces: NetworkInterface[], t: number) => void
  /** Adds one poll of CPU load, memory and storage. */
  recordUsage: (resources: SystemResources, t: number) => void
  clear: () => void
}

/**
 * Throughput of every interface, CPU load, memory and storage,
 * recorded app-wide (see useLiveChartsRecorder, mounted in Layout) so
 * the Dashboard charts open with whatever was recorded while the app was open on any page.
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
  usage: NO_USAGE,
  // Turning off drops the recording: kept, it would later be drawn (and
  // its last value shown as the current rate) as if it were live.
  setEnabled: (enabled) => set(enabled ? { enabled } : { enabled, throughput: {}, baselines: {}, usage: NO_USAGE }),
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
        throughput[iface.name] = [...(throughput[iface.name] ?? []), sample].slice(-MAX_SAMPLES)
      }
      return { throughput, baselines }
    }),
  recordUsage: (resources, t) =>
    set(({ usage }) => {
      const now = usageOf(resources)
      const add = (samples: Sample[], v: number | undefined) =>
        v === undefined ? samples : [...samples.filter((sample) => t - sample.t <= CHART_WINDOW_MS), { t, v }]
      return {
        usage: {
          cpu: add(usage.cpu, now.cpu),
          memory: add(usage.memory, now.memory),
          storage: add(usage.storage, now.storage),
        },
      }
    }),
  clear: () => set({ throughput: {}, baselines: {}, usage: NO_USAGE }),
}))

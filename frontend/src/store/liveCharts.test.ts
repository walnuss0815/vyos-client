import { beforeEach, describe, expect, it } from 'vitest'
import type { NetworkInterface, SystemResources } from '../lib/vyosApi'
import { CHART_WINDOW_MS, useLiveChartsStore } from './liveCharts'

function iface(name: string, rxBytes?: number, txBytes?: number): NetworkInterface {
  return { name, mtu: 1500, operState: 'up', adminState: 'up', addresses: [], rxBytes, txBytes }
}

const record = (interfaces: NetworkInterface[], t: number) => useLiveChartsStore.getState().record(interfaces, t)
const samples = (name: string) => useLiveChartsStore.getState().throughput[name] ?? []

beforeEach(() => {
  useLiveChartsStore.setState({ enabled: true })
  useLiveChartsStore.getState().clear()
})

describe('useLiveChartsStore', () => {
  it('records no samples on the first poll (nothing to diff against yet)', () => {
    record([iface('eth0', 1000, 2000)], 1000)
    expect(samples('eth0')).toEqual([])
  })

  it('computes bytes/sec from two successive polls', () => {
    record([iface('eth0', 1000, 2000)], 1000)
    // 5 seconds later, +5000 rx bytes and +20000 tx bytes -> 1000 B/s and 4000 B/s.
    record([iface('eth0', 6000, 22000)], 6000)
    expect(samples('eth0')).toEqual([{ t: 6000, rxBps: 1000, txBps: 4000 }])
  })

  it('clamps a counter reset (e.g. PPPoE reconnect) to 0 instead of a negative or huge rate', () => {
    record([iface('eth0', 500_000, 500_000)], 1000)
    record([iface('eth0', 100, 100)], 2000)
    expect(samples('eth0')).toEqual([{ t: 2000, rxBps: 0, txBps: 0 }])
  })

  it('records every interface independently', () => {
    record([iface('eth0', 0, 0), iface('eth1', 10_000, 20_000)], 1000)
    record([iface('eth0', 2000, 4000), iface('eth1', 10_000, 30_000)], 3000)
    expect(samples('eth0')).toEqual([{ t: 3000, rxBps: 1000, txBps: 2000 }])
    expect(samples('eth1')).toEqual([{ t: 3000, rxBps: 0, txBps: 5000 }])
  })

  it('skips interfaces the kernel reported no counters for', () => {
    record([iface('eth2')], 1000)
    record([iface('eth2')], 2000)
    expect(useLiveChartsStore.getState().throughput).toEqual({})
  })

  it('ignores a repeated timestamp', () => {
    record([iface('eth0', 0, 0)], 1000)
    record([iface('eth0', 1000, 1000)], 2000)
    record([iface('eth0', 1000, 1000)], 2000)
    expect(samples('eth0')).toHaveLength(1)
  })

  it('keeps at most 150 samples per interface', () => {
    for (let i = 0; i < 152; i++) record([iface('eth0', i * 1000, i * 1000)], 1000 + i * 2000)
    expect(samples('eth0')).toHaveLength(150)
    expect(samples('eth0').at(-1)?.t).toBe(1000 + 151 * 2000)
  })

  it('records CPU, memory and storage of the last 5 minutes, and skips what VyOS leaves out', () => {
    const resources: SystemResources = {
      uptime: { uptime: '1d', load1: 5, load5: 3, load15: 1 },
      cpu: { cores: 4, model: '' },
      memory: { totalBytes: 200, freeBytes: 150, usedBytes: 50 },
      measuredAt: 0,
    }
    const { recordUsage, clear } = useLiveChartsStore.getState()
    const usage = () => useLiveChartsStore.getState().usage
    recordUsage(resources, 1000)
    recordUsage(resources, 2000)
    recordUsage({ ...resources, uptime: { ...resources.uptime, load1: 7 } }, 2000 + CHART_WINDOW_MS)
    expect(usage()).toEqual({
      cpu: [{ t: 2000, v: 5 }, { t: 2000 + CHART_WINDOW_MS, v: 7 }],
      memory: [{ t: 2000, v: 25 }, { t: 2000 + CHART_WINDOW_MS, v: 25 }],
      storage: [],
    })

    clear()
    expect(usage().cpu).toEqual([])
    recordUsage(resources, 1000)
    useLiveChartsStore.getState().setEnabled(false)
    expect(usage().cpu).toEqual([])
  })

  it('turning live charts off drops the recording, so a later visit never shows stale rates as current', () => {
    record([iface('eth0', 0, 0)], 1000)
    record([iface('eth0', 1000, 1000)], 2000)
    useLiveChartsStore.getState().setEnabled(false)
    expect(useLiveChartsStore.getState().throughput).toEqual({})
    expect(useLiveChartsStore.getState().baselines).toEqual({})
  })

  it('clear empties recorded samples but keeps the toggle', () => {
    useLiveChartsStore.getState().setEnabled(false)
    record([iface('eth0', 0, 0)], 1000)
    record([iface('eth0', 1000, 1000)], 2000)
    useLiveChartsStore.getState().clear()
    expect(useLiveChartsStore.getState().throughput).toEqual({})
    expect(useLiveChartsStore.getState().baselines).toEqual({})
    expect(useLiveChartsStore.getState().enabled).toBe(false)
  })
})

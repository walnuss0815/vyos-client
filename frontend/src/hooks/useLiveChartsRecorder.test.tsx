import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, renderHook, waitFor } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIVE_CHART_REFETCH_MS, SLOW_REFETCH_MS, useLiveChartsStore } from '../store/liveCharts'
import { server } from '../test/mocks/server'
import { createTestQueryClient } from '../test/testUtils'
import { useInterfaces } from './useInterfaces'
import { IDLE_PAUSE_MS, useLiveChartsRecorder } from './useLiveChartsRecorder'

function setup({ route = '/firewall', idleMs }: { route?: string; idleMs?: number } = {}) {
  let calls = 0
  server.use(
    http.get('/api/interfaces', async () => {
      calls++
      const bytes = calls * 2048
      const measuredAt = Date.now()
      // The answer never arrives in the same millisecond.
      await delay(2)
      return HttpResponse.json({
        interfaces: [{ name: 'eth0', mtu: 1500, operState: 'up', adminState: 'up', addresses: [], rxBytes: bytes, txBytes: bytes }],
        measuredAt,
      })
    }),
  )
  const queryClient = createTestQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
    </QueryClientProvider>
  )
  // Also returns dataUpdatedAt, so a test can wait until the recorder
  // has actually rendered a poll before asserting that nothing changed.
  const { result } = renderHook(
    () => {
      useLiveChartsRecorder(idleMs)
      return useInterfaces().dataUpdatedAt
    },
    { wrapper },
  )
  /** Fires one more poll and waits until it has been rendered. */
  const poll = async () => {
    const before = result.current
    await queryClient.refetchQueries({ queryKey: ['interfaces'] })
    await waitFor(() => expect(result.current).not.toBe(before))
  }
  /** How many observers ask for this polling - the router load the toggle exists to cut. */
  const pollers = (key: string, ms: number) => {
    const query = queryClient.getQueryCache().find({ queryKey: [key] })
    return query?.observers.filter(({ options: { refetchInterval, enabled } }) => {
      if (enabled === false) return false
      const interval = typeof refetchInterval === 'function' ? refetchInterval(query) : refetchInterval
      return interval === ms
    }).length
  }
  const fastPollers = () => pollers('interfaces', LIVE_CHART_REFETCH_MS)
  const usagePollers = () => pollers('system-resources', SLOW_REFETCH_MS)
  const slowPollers = () => pollers('interfaces', SLOW_REFETCH_MS)
  return { poll, fastPollers, slowPollers, usagePollers, calls: () => calls }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const samples = () => useLiveChartsStore.getState().throughput.eth0 ?? []
const firstPollSeen = () => waitFor(() => expect(useLiveChartsStore.getState().baselines.eth0).toBeDefined())

beforeEach(() => {
  useLiveChartsStore.setState({ enabled: true })
  useLiveChartsStore.getState().clear()
})

function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
}
afterEach(() => vi.restoreAllMocks())

describe('useLiveChartsRecorder', () => {
  it('records a sample once a second poll arrives', async () => {
    const { poll, fastPollers } = setup()
    await firstPollSeen()

    await poll()

    expect(samples()).toHaveLength(1)
    expect(fastPollers()).toBe(1)
  })

  it('records CPU, memory and storage on every page, but later and less often', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { usagePollers } = setup()
      await firstPollSeen()
      // The page that was opened comes first.
      expect(useLiveChartsStore.getState().usage.cpu).toEqual([])
      expect(usagePollers()).toBe(0)
      await act(() => vi.advanceTimersByTimeAsync(SLOW_REFETCH_MS))
      await waitFor(() => expect(useLiveChartsStore.getState().usage.cpu).toHaveLength(1))
      expect(usagePollers()).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('neither polls every 2s nor records while live charts are off', async () => {
    useLiveChartsStore.getState().setEnabled(false)
    const { poll, fastPollers, usagePollers, calls } = setup()
    await waitFor(() => expect(calls()).toBe(1))

    await poll()
    await poll()

    expect(usagePollers()).toBe(0)
    expect(useLiveChartsStore.getState().usage.cpu).toEqual([])

    expect(calls()).toBe(3)
    expect(fastPollers()).toBe(0)
    expect(useLiveChartsStore.getState().throughput).toEqual({})
    expect(useLiveChartsStore.getState().baselines).toEqual({})
  })

  // Every poll renews the login, so recording on forever would stop an
  // idle tab from ever being signed out.
  it('stops polling and recording after the idle time without input on pages other than the Dashboard', async () => {
    const { poll, fastPollers, usagePollers, calls } = setup({ idleMs: 50 })
    await waitFor(() => expect(calls()).toBe(1))
    await sleep(100)

    await poll()

    expect(usagePollers()).toBe(0)

    expect(samples()).toEqual([])
    expect(fastPollers()).toBe(0)
  })

  // Polling renews the login, so the idle sign-out happens this long
  // plus the backend's 30-minute SessionTTL after the last input.
  it('pauses soon enough that an idle tab is signed out within 35 minutes', () => {
    expect(IDLE_PAUSE_MS).toBeLessThanOrEqual(5 * 60 * 1000)
  })

  it('drops the recording once it pauses, so no stale rate is shown as current', async () => {
    useLiveChartsStore.setState({ throughput: { eth0: [{ t: 1, rxBps: 2048, txBps: 2048 }] } })
    setup({ route: '/interfaces/live', idleMs: 50 })
    await sleep(100)

    await waitFor(() => expect(useLiveChartsStore.getState().throughput).toEqual({}))
  })

  it('goes on more slowly in the background, longer than the idle time', async () => {
    const { poll, fastPollers, slowPollers } = setup({ idleMs: 300 })
    await firstPollSeen()
    setVisibility('hidden')
    expect([fastPollers(), slowPollers()]).toEqual([0, 1])
    await sleep(400)

    await poll()
    expect(samples()).toHaveLength(1)

    // Coming back must not drop the recording either.
    setVisibility('visible')
    expect([fastPollers(), slowPollers()]).toEqual([1, 0])
    expect(samples()).toHaveLength(1)
  })

  it('polls in the background', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { calls } = setup()
      await waitFor(() => expect(calls()).toBe(1))
      await act(() => vi.advanceTimersByTimeAsync(SLOW_REFETCH_MS + 100))
      await waitFor(() => expect(calls()).toBe(2))
    } finally {
      vi.useRealTimers()
    }
  })

  it('records a reading that another tab has loaded only once', async () => {
    const { poll } = setup()
    await firstPollSeen()
    await poll()
    vi.spyOn(Date, 'now').mockReturnValue(useLiveChartsStore.getState().baselines.eth0.t)
    await poll()
    expect(samples()).toHaveLength(1)
  })

  it('starts again when the clock of the backend goes back', async () => {
    const { poll } = setup()
    await firstPollSeen()
    await poll()
    const { t } = useLiveChartsStore.getState().baselines.eth0
    const now = vi.spyOn(Date, 'now').mockReturnValue(t - 3_600_000)
    await poll()
    expect(samples()).toEqual([])
    now.mockReturnValue(t - 3_598_000)
    await poll()
    expect(samples()).toHaveLength(1)
  })

  it('keeps recording on the Dashboard while idle', async () => {
    const { poll } = setup({ route: '/', idleMs: 50 })
    await firstPollSeen()
    await sleep(100)

    await poll()

    expect(samples()).toHaveLength(1)
  })

  it('resumes recording on keyboard input', async () => {
    const { poll, calls } = setup({ idleMs: 300 })
    await waitFor(() => expect(calls()).toBe(1))
    await sleep(400)

    fireEvent.keyDown(window)
    // The pause dropped the old baseline, so the first poll only sets a
    // new one - no sample averaged over the whole idle gap.
    await poll()
    await poll()

    expect(samples()).toHaveLength(1)
  })
})

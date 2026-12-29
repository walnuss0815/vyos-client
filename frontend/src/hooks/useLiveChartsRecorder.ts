import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { LIVE_CHART_REFETCH_MS, USAGE_BACKGROUND_REFETCH_MS, useLiveChartsStore } from '../store/liveCharts'
import { useHintsStore } from '../store/hints'
import { useInterfaces } from './useInterfaces'
import { useSystemResources } from './useSystemResources'

/** Every poll renews the login, so an idle tab is signed out this long
 * plus the backend's 30-minute SessionTTL after the last input (see
 * docs/security.md). Kept short; 5 minutes is also the chart window. */
export const IDLE_PAUSE_MS = 5 * 60 * 1000

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const

/** True once there has been no mouse or keyboard input for `timeoutMs`. */
function useUserIdle(timeoutMs: number): boolean {
  const [idle, setIdle] = useState(false)

  useEffect(() => {
    let last = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      const remaining = last + timeoutMs - Date.now()
      if (remaining > 0) {
        timer = setTimeout(check, remaining)
        return
      }
      timer = undefined
      setIdle(true)
    }
    // Only the first input after going idle touches state or timers, so
    // a stream of pointermove events stays cheap.
    const onActivity = () => {
      last = Date.now()
      if (timer === undefined) {
        setIdle(false)
        timer = setTimeout(check, timeoutMs)
      }
    }
    timer = setTimeout(check, timeoutMs)
    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, onActivity, { passive: true })
    return () => {
      clearTimeout(timer)
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onActivity)
    }
  }, [timeoutMs])

  return idle
}

/** Polls interface counters at the live-chart cadence on every page, and
 * CPU, memory and storage less often, and feeds them into
 * useLiveChartsStore, so the Dashboard's charts open pre-filled. Mounted once, in Layout. With "Live charts"
 * off it neither polls nor records; after `idleMs` without input it
 * pauses too, except on the Dashboard, which keeps working as a
 * wall display the way it always has. Stopping drops the recording. */
export function useLiveChartsRecorder(idleMs: number = IDLE_PAUSE_MS): void {
  const enabled = useLiveChartsStore((s) => s.enabled)
  const record = useLiveChartsStore((s) => s.record)
  const recordUsage = useLiveChartsStore((s) => s.recordUsage)
  const clear = useLiveChartsStore((s) => s.clear)
  const idle = useUserIdle(idleMs)
  const onDashboard = useLocation().pathname === '/'
  const active = enabled && (!idle || onDashboard)
  const { data, dataUpdatedAt } = useInterfaces(active ? LIVE_CHART_REFETCH_MS : false)

  // The Dashboard makes this faster while it is open.
  const resources = useSystemResources(active ? USAGE_BACKGROUND_REFETCH_MS : false)

  // Also without live charts, from whatever loads the interfaces.
  const recordErrors = useHintsStore((s) => s.recordErrors)
  useEffect(() => {
    if (data) recordErrors(data)
  }, [data, recordErrors])

  // Each poll is recorded at most once: on resuming, the last poll from
  // before the pause must not become a baseline for a rate averaged
  // over the whole pause.
  const lastRecordedAt = useRef(0)
  useEffect(() => {
    if (!active || !data || dataUpdatedAt <= lastRecordedAt.current) return
    lastRecordedAt.current = dataUpdatedAt
    record(data, dataUpdatedAt)
  }, [active, data, dataUpdatedAt, record])

  const lastUsageAt = useRef(0)
  useEffect(() => {
    if (!active || !resources.data || resources.dataUpdatedAt <= lastUsageAt.current) return
    lastUsageAt.current = resources.dataUpdatedAt
    recordUsage(resources.data, resources.dataUpdatedAt)
  }, [active, resources.data, resources.dataUpdatedAt, recordUsage])

  // A paused recording would otherwise keep its last rate on screen
  // (e.g. the Rate column on Live State) as if it were current.
  useEffect(() => {
    if (!active) clear()
  }, [active, clear])
}

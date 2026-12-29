import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { getInterfaces, getSystemResources } from '../lib/vyosApi'
import { LIVE_CHART_REFETCH_MS, SLOW_REFETCH_MS, useLiveChartsStore } from '../store/liveCharts'
import { useHintsStore } from '../store/hints'
import { useLiveState } from './useLiveState'

/** Every poll renews the login, so an idle tab in front is signed out this long
 * plus the backend's 30-minute SessionTTL after the last input (see
 * docs/security.md). Kept short; 5 minutes is also the chart window. */
export const IDLE_PAUSE_MS = 5 * 60 * 1000

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const

const isHidden = () => document.visibilityState === 'hidden'

function onVisibilityChange(listener: () => void) {
  document.addEventListener('visibilitychange', listener)
  return () => document.removeEventListener('visibilitychange', listener)
}

/** True once there has been no mouse or keyboard input for `timeoutMs`. The
 * time doesn't run while the tab is in the background, where there can be
 * none, and coming back counts as input. */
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
    const onVisibility = () => {
      if (!isHidden()) return onActivity()
      clearTimeout(timer)
      timer = undefined
    }
    if (!isHidden()) timer = setTimeout(check, timeoutMs)
    const stopVisibility = onVisibilityChange(onVisibility)
    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, onActivity, { passive: true })
    return () => {
      clearTimeout(timer)
      stopVisibility()
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onActivity)
    }
  }, [timeoutMs])

  return idle
}

/** Polls interface counters at the live-chart cadence on every page, and
 * CPU, memory and storage less often, and feeds them into
 * useLiveChartsStore, so the Dashboard's charts open pre-filled. It goes
 * on more slowly while the tab is in the background. Mounted once, in Layout. With "Live charts"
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
  const pollMs = useSyncExternalStore(onVisibilityChange, isHidden) ? SLOW_REFETCH_MS : LIVE_CHART_REFETCH_MS
  const { data } = useLiveState({
    queryKey: ['interfaces'],
    queryFn: () => getInterfaces(pollMs),
    refetchInterval: active && pollMs,
    refetchIntervalInBackground: true,
  })

  // Not at once: a page that has just been opened needs its own data first.
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SLOW_REFETCH_MS)
    return () => clearTimeout(timer)
  }, [])
  // The Dashboard loads this itself, and more often.
  const { data: resources } = useQuery({
    queryKey: ['system-resources'],
    queryFn: () => getSystemResources(SLOW_REFETCH_MS),
    enabled: active && settled,
    refetchInterval: SLOW_REFETCH_MS,
    refetchIntervalInBackground: true,
  })

  // Also without live charts, from whatever loads the interfaces.
  const recordErrors = useHintsStore((s) => s.recordErrors)
  useEffect(() => {
    if (data) recordErrors(data.interfaces)
  }, [data, recordErrors])

  // Each poll is recorded at most once: on resuming, the last poll from
  // before the pause must not become a baseline for a rate averaged
  // over the whole pause.
  const lastRecordedAt = useRef(0)
  useEffect(() => {
    if (!active || !data || data.measuredAt === lastRecordedAt.current) return
    // The clock of the backend went back: old samples would be in the future.
    if (data.measuredAt < lastRecordedAt.current) clear()
    lastRecordedAt.current = data.measuredAt
    record(data.interfaces, data.measuredAt)
  }, [active, data, record, clear])

  const lastUsageAt = useRef(0)
  useEffect(() => {
    if (!active || !resources || resources.measuredAt === lastUsageAt.current) return
    if (resources.measuredAt < lastUsageAt.current) clear()
    lastUsageAt.current = resources.measuredAt
    recordUsage(resources, resources.measuredAt)
  }, [active, resources, recordUsage, clear])

  // A paused recording would otherwise keep its last rate on screen
  // (e.g. the Rate column on Live State) as if it were current.
  useEffect(() => {
    if (!active) clear()
  }, [active, clear])
}

import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError } from '../lib/api'
import { getLogs, type GetLogsParams } from '../lib/vyosApi'
import { mergeLogLines } from '../lib/mergeLogLines'

/** Dedicated auto-poll cadence for the Logs page - same reasoning and
 * same fixed value as the Dashboard's live charts
 * (DashboardPage.tsx's LIVE_CHART_REFETCH_MS): independent of the
 * shared 15/30/60s auto-refresh preference, since every poll is a real
 * op-mode round-trip to the router and this is opt-in via its own
 * toggle, not tied to that shared setting. */
const LOG_AUTO_POLL_MS = 5000

/** Upper bound on how much accumulated log text auto-poll mode keeps
 * on screen - each poll can only append what mergeLogLines finds to be
 * genuinely new, but an auto-poll session left running for a long time
 * would otherwise grow this without limit. */
const MAX_DISPLAY_LINES = 5000

export interface UseLogsOptions extends GetLogsParams {
  /** When true, polls at LOG_AUTO_POLL_MS and appends only the
   * genuinely new lines each successful poll finds (see
   * mergeLogLines) instead of replacing the view outright - reads like
   * a live-appending tail. When false, only an explicit refetch()
   * call fetches anything new. */
  autoPoll: boolean
  /** Set false to skip fetching entirely - e.g. source=container with
   * no containers configured yet, where there's nothing valid to ask
   * for. Defaults to true. */
  enabled?: boolean
}

/**
 * Fetches one of this app's curated log sources (see getLogs) and,
 * when autoPoll is on, accumulates successive polls into a single
 * appending view via mergeLogLines - VyOS has no incremental/`--since`
 * fetch mode, so every poll is a fresh bounded snapshot; this is what
 * turns that into something that reads like `tail -f` instead of the
 * displayed lines being replaced/flickering on every poll.
 *
 * Changing any of source/facility/priority/container/lines resets the
 * accumulated view - there's nothing meaningful to carry over once the
 * underlying command itself changed.
 */
export function useLogs(options: UseLogsOptions) {
  const { autoPoll, enabled = true, ...params } = options
  const { source, facility, priority, container, lines } = params

  const queryKey = ['logs', source, facility, priority, container, lines]
  const query = useQuery({
    queryKey,
    queryFn: () => getLogs(params),
    refetchInterval: autoPoll ? LOG_AUTO_POLL_MS : false,
    enabled,
  })

  const command = JSON.stringify(queryKey)
  // `all` is what the router has shown so far, `cleared` how many of its first
  // lines "Clear" has hidden. A poll merges against `all`, so that the same
  // line coming again later is a new one and shows.
  const [shown, setShown] = useState<{ command: string; updatedAt: number; all: string[]; cleared: number }>({
    command,
    updatedAt: 0,
    all: [],
    cleared: 0,
  })

  // During the render, not in an effect: that would show the lines of the
  // previous log for a moment. `dataUpdatedAt` changes with every poll, even
  // if it returns the same lines.
  if (shown.command !== command || shown.updatedAt !== query.dataUpdatedAt) {
    const same = shown.command === command
    const previous = same ? shown.all : []
    const merged = query.data ? mergeLogLines(previous, query.data.lines) : previous
    // mergeLogLines gives back the new lines themselves if nothing overlaps:
    // then nothing of what was cleared is left.
    const kept = same && merged !== query.data?.lines ? shown.cleared : 0
    const dropped = Math.max(0, merged.length - MAX_DISPLAY_LINES)
    setShown({
      command,
      updatedAt: query.dataUpdatedAt,
      all: merged.slice(dropped),
      cleared: Math.max(0, kept - dropped),
    })
  }

  return {
    lines: shown.all.slice(shown.cleared),
    truncated: query.data?.truncated ?? false,
    loaded: query.data !== undefined,
    isError: query.isError,
    /** What VyOS or the backend says about the log itself. */
    error: query.error instanceof ApiError && query.error.status === 422 ? query.error.message : undefined,
    isFetching: query.isFetching,
    /** Shows what was cleared again. */
    refetch: () => {
      setShown((current) => ({ ...current, cleared: 0 }))
      return query.refetch()
    },
    clear: () => setShown((current) => ({ ...current, cleared: current.all.length })),
  }
}

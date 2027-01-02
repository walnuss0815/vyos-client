import { useEffect, useEffectEvent } from 'react'
import { ApiError } from '../lib/api'

const POLL_MS = 2_000
const REQUEST_TIMEOUT_MS = 10_000

/** Gives a request a time limit: while something restarts, one can hang. */
export async function withTimeLimit<T>(request: (signal: AbortSignal) => Promise<T>, limitMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const limit = new AbortController()
  const timeout = setTimeout(() => limit.abort(), limitMs)
  try {
    return await request(limit.signal)
  } finally {
    clearTimeout(timeout)
  }
}

interface WaitUntilOptions<T> {
  /** Looks once. Undefined means not yet, and so does an error. */
  check: () => Promise<T | undefined>
  onDone: (result: T) => void
  giveUpAfterMs: number
  /** The time between two checks. The first one comes sooner. */
  pollMs?: number
  /** Gets the error of the last check, if it had one. */
  onTooLate: (error: unknown) => void
  /** After each check without any answer of the app. */
  onUnreachable?: () => void
}

/** Looks again and again while the app or the router restarts. Starts again
 * with another `key`, and does nothing while it is null. */
export function useWaitUntil<T>(key: unknown, options: WaitUntilOptions<T>) {
  const check = useEffectEvent(options.check)
  const done = useEffectEvent(options.onDone)
  const tooLate = useEffectEvent(options.onTooLate)
  const unreachable = useEffectEvent(() => options.onUnreachable?.())
  const { giveUpAfterMs, pollMs = POLL_MS } = options

  useEffect(() => {
    if (key === null) return
    // Not the time of the restart: a login or a certificate that has to be
    // accepted can take the user a while.
    const started = Date.now()
    let timer: ReturnType<typeof setTimeout>
    let stopped = false

    async function poll() {
      let result: T | undefined
      let error: unknown
      try {
        result = await check()
      } catch (err) {
        error = err
      }
      if (stopped) return
      if (result !== undefined) {
        done(result)
        return
      }
      if (Date.now() - started > giveUpAfterMs) {
        tooLate(error)
        return
      }
      timer = setTimeout(() => void poll(), pollMs)
      if (error !== undefined && !(error instanceof ApiError)) unreachable()
    }

    timer = setTimeout(() => void poll(), POLL_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [key, giveUpAfterMs, pollMs])
}

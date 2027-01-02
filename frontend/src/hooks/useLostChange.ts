import { useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { isMaskedPath } from '../lib/masking'
import { getConfigTree } from '../lib/vyosApi'
import { isCommitActive } from '../store/appUpdate'
import { useLostChangeStore } from '../store/lostChange'
import { useWaitUntil, withTimeLimit } from './useWaitUntil'

/** The whole configuration is big, and the router is busy. */
const POLL_MS = 5_000
/** As long as the backend gives VyOS for it, see Config.Timeout in
 * backend/internal/vyos/client.go. */
const LOAD_TIMEOUT_MS = 30_000

/** Loads the configuration again and again until a lost change is in it, or until
 * VyOS must be done. Until then, useLockReason locks what has numbers. */
export function useLostChange() {
  const queryClient = useQueryClient()
  const lost = useLostChangeStore((s) => s.lost)
  const first = useRef<{ of: typeof lost; config: string }>(undefined)

  useWaitUntil(lost, {
    pollMs: POLL_MS,
    giveUpAfterMs: Infinity,
    check: async () => {
      if (lost === null) return undefined
      // Without a last look: that can fail, and onDone loads everything anyway.
      if (Date.now() > lost.until) return true
      const { data } = await withTimeLimit((signal) => getConfigTree([], signal), LOAD_TIMEOUT_MS)
      const config = JSON.stringify(data)
      if (first.current?.of !== lost) {
        first.current = { of: lost, config }
        // It can already be there. Nobody knows, but the lists should show it.
        invalidateConfigQueries(queryClient)
      }
      // Hidden values count as active, so they prove nothing on their own.
      const canCompare = lost.changes.some(({ op }) => !isMaskedPath(op.path))
      const isThere = first.current.config !== config || (canCompare && isCommitActive(lost.changes, data))
      return isThere || undefined
    },
    onDone: () => {
      // In this order, so that the lists stay locked until they are loaded too.
      invalidateConfigQueries(queryClient)
      useLostChangeStore.setState({ lost: null })
    },
    onTooLate: () => {},
  })
}

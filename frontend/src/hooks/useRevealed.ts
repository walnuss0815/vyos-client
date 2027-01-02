import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { fullPath, startsWith } from '../lib/queuedRows'
import { useConfigVersionStore } from '../store/configVersion'
import { usePendingChangesStore, type PendingChange } from '../store/pendingChanges'

/** Time to read and copy a value. Nothing tells the page that it was changed
 * elsewhere, or that nobody sits in front of it any more. */
export const REVEALED_MS = 2 * 60_000

/** The secret at `path` after it was revealed, and a way to set or forget it.
 * It is forgotten as soon as it can be outdated, because the masked values look
 * the same: with any change to the queue at or above `path`, when anything that
 * can change the configuration is done, when the configuration there is
 * fetched again with other data, and after REVEALED_MS. */
export function useRevealed(path: string[]) {
  const queryClient = useQueryClient()
  const target = path.join(' ')
  const [revealed, setRevealed] = useState<{ value: string; path: string[]; target: string }>()

  useEffect(() => {
    if (!revealed) return
    const forget = () => setRevealed(undefined)
    const timer = setTimeout(forget, REVEALED_MS)

    const queuedHere = (changes: PendingChange[]) =>
      changes
        .filter(({ op }) => startsWith(revealed.path, fullPath(op)) || startsWith(fullPath(op), revealed.path))
        .map(({ id }) => id)
        .join()
    const queued = queuedHere(usePendingChangesStore.getState().changes)
    const stopQueue = usePendingChangesStore.subscribe(({ changes }) => {
      if (queuedHere(changes) !== queued) forget()
    })

    // Whatever can have changed the configuration, see invalidateConfigQueries.
    const version = useConfigVersionStore.getState().version
    const stopVersion = useConfigVersionStore.subscribe((state) => {
      if (state.version !== version) forget()
    })

    // A request that was already running doesn't count: it isn't newer than the
    // value. Each request of a query has a promise of its own. Nor does one that
    // brings the same data: other parts of the page load the configuration at any
    // time, and the value would be gone before it could be read.
    const cache = queryClient.getQueryCache()
    const before = new Map(cache.getAll().map((query) => [query, { promise: query.promise, data: query.state.data }]))
    const stopCache = cache.subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return
      const [name, ...root] = event.query.queryKey as string[]
      if (name !== 'config-tree' || !startsWith(revealed.path, root)) return
      const old = before.get(event.query)
      if (old?.promise !== event.query.promise && old?.data !== event.query.state.data) forget()
    })

    return () => {
      clearTimeout(timer)
      stopQueue()
      stopVersion()
      stopCache()
    }
  }, [revealed, queryClient])

  return {
    revealed: revealed?.target === target ? revealed.value : undefined,
    setRevealed: (value: string | undefined) =>
      setRevealed(value === undefined ? undefined : { value, path, target }),
  }
}

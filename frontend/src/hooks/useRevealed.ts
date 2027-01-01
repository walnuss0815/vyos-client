import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { fullPath, startsWith } from '../lib/queuedRows'
import { usePendingChangesStore, type PendingChange } from '../store/pendingChanges'

/** The secret at `path` after it was revealed, and a way to set or forget it.
 * It is forgotten as soon as it can be outdated, because the masked values look
 * the same: with any change to the queue at or above `path`, and when the
 * configuration there is fetched again. */
export function useRevealed(path: string[]) {
  const queryClient = useQueryClient()
  const target = path.join(' ')
  const [revealed, setRevealed] = useState<{ value: string; path: string[]; target: string }>()

  useEffect(() => {
    if (!revealed) return
    const forget = () => setRevealed(undefined)

    const queuedHere = (changes: PendingChange[]) =>
      changes
        .filter(({ op }) => startsWith(revealed.path, fullPath(op)) || startsWith(fullPath(op), revealed.path))
        .map(({ id }) => id)
        .join()
    const queued = queuedHere(usePendingChangesStore.getState().changes)
    const stopQueue = usePendingChangesStore.subscribe(({ changes }) => {
      if (queuedHere(changes) !== queued) forget()
    })

    // A request that was already running doesn't count: it isn't newer than the
    // value. Each request of a query has a promise of its own.
    const cache = queryClient.getQueryCache()
    const running = new Map(cache.getAll().map((query) => [query, query.promise]))
    const stopCache = cache.subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return
      const [name, ...root] = event.query.queryKey as string[]
      if (name !== 'config-tree' || !startsWith(revealed.path, root)) return
      if (running.get(event.query) !== event.query.promise) forget()
    })

    return () => {
      stopQueue()
      stopCache()
    }
  }, [revealed, queryClient])

  return {
    revealed: revealed?.target === target ? revealed.value : undefined,
    setRevealed: (value: string | undefined) =>
      setRevealed(value === undefined ? undefined : { value, path, target }),
  }
}

import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { useConfirmWindowStore } from '../store/confirmWindow'
import { useLostChangeStore } from '../store/lostChange'
import { usePendingChangesStore } from '../store/pendingChanges'

const OUTDATED =
  'The router has a newer configuration than the one shown here. You can make changes once it is loaded.'
const UNCONFIRMED =
  'The last change is not confirmed yet, and VyOS can still undo it. You can make changes here once that is decided.'
const STILL_BUSY =
  "The router may still be applying your last change, and then the numbers here change. You can make changes once it is done, after 3 minutes at the latest. Don't reload the page until then."

/** Why nothing that is addressed by a number may be changed now, if so: the
 * number can be that of another entry. `queryKey` is that of the configuration
 * shown. */
export function useLockReason(queryKey: QueryKey): string | undefined {
  const queryClient = useQueryClient()
  // Straight from the cache: the result of a query doesn't change when a commit
  // makes it outdated while it is already being fetched.
  const outdated = useSyncExternalStore(
    queryClient.getQueryCache().subscribe,
    () => queryClient.getQueryState(queryKey)?.isInvalidated === true,
  )
  // A commit stays in the queue until it is confirmed, which shows the same
  // numbers before and after it is undone. Nothing does that for the others,
  // nor for a commit with a change that was dropped from the queue, such as by
  // "Restore" in the Config Tree: the numbers are no longer those of the commit.
  const window = useConfirmWindowStore((s) => s.window)
  const queued = usePendingChangesStore((s) => s.changes)
  const unconfirmed =
    window !== null &&
    (window.kind !== 'commit' ||
      window.abandoned === true ||
      window.changes.some(({ id }) => !queued.some((c) => c.id === id)))
  const isLost = useLostChangeStore((s) => s.lost !== null)
  if (unconfirmed) return UNCONFIRMED
  if (outdated) return OUTDATED
  return isLost ? STILL_BUSY : undefined
}

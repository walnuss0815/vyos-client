import { groupChanges } from '../lib/describeChanges'
import { usePendingChangesStore } from '../store/pendingChanges'

/** How many changes are queued, counted like in the commit bar. */
export function useQueuedChangeCount() {
  return usePendingChangesStore((s) => groupChanges(s.changes).length)
}

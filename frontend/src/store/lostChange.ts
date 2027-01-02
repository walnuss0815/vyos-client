import { create } from 'zustand'
import type { PendingChange } from './pendingChanges'

/** How long a commit can take after it was sent: it waits for its turn, and then
 * the backend gives VyOS time for it. See commitQueueWait and maxCommitTime in
 * backend/internal/vyos/commitgate.go. */
export const MAX_COMMIT_MS = (25 + 2 * 60) * 1000

export interface LostChange {
  /** `Date.now()` timestamp of when VyOS must be done with it. */
  until: number
  /** What it changes, or nothing if that isn't known, such as for an import. */
  changes: PendingChange[]
}

interface LostChangeState {
  lost: LostChange | null
  /** Waits for this one too, if there is another one already. */
  wait: (lost: LostChange) => void
}

/**
 * A change whose answer was lost, or came too late, and that nothing else on the
 * page shows: an import, a rollback or a restore, or a commit that is no longer
 * in the queue. VyOS can still be working on it. useLostChange waits for it.
 * shortcut: in memory only, so a reload of the page unlocks the lists, store the
 * time if that causes trouble.
 */
export const useLostChangeStore = create<LostChangeState>()((set) => ({
  lost: null,
  wait: (next) =>
    set(({ lost }) => {
      if (lost === null) return { lost: next }
      const isKnown = lost.changes.length > 0 && next.changes.length > 0
      return {
        lost: {
          until: Math.max(lost.until, next.until),
          changes: isKnown ? [...lost.changes, ...next.changes] : [],
        },
      }
    }),
}))

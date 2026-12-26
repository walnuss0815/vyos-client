import { create } from 'zustand'
import type { PendingChange } from './pendingChanges'

export interface ConfirmWindow {
  kind: 'commit' | 'import' | 'rollback'
  /** `Date.now()` timestamp of when VyOS undoes the change unless confirmed. */
  endsAt: number
  /** What to record as committed once confirmed (empty for a rollback). */
  changes: PendingChange[]
  /** Whether to save right after confirming ("Commit & Save"). */
  alsoSave: boolean
  /** The mounted component offering the "Keep" button, or null when
   * that is up to the commit bar. */
  owner: string | null
}

interface ConfirmWindowState {
  window: ConfirmWindow | null
  open: (window: ConfirmWindow) => void
  close: () => void
  /** Hands the "Keep" button over to the commit bar when `owner` unmounts. */
  release: (owner: string) => void
  /** Drops the recorded changes but keeps the window, for when another
   * user may be the next to see it. */
  forgetChanges: () => void
}

/**
 * The commit-confirm window this tab started and hasn't settled yet.
 * VyOS has a single timer for commit, import and rollback, and some
 * releases apply a second commit even though they reject it while the
 * timer runs, so all three check this before starting anything.
 * Stays set for a while after `endsAt` - see useCommitConfirm.
 * In memory only: a page reload loses it.
 */
export const useConfirmWindowStore = create<ConfirmWindowState>((set) => ({
  window: null,
  open: (window) => set({ window }),
  close: () => set({ window: null }),
  release: (owner) =>
    set((state) => (state.window?.owner === owner ? { window: { ...state.window, owner: null } } : state)),
  forgetChanges: () => set((state) => (state.window ? { window: { ...state.window, changes: [] } } : state)),
}))

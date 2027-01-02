import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { carriesSecret } from '../lib/masking'
import type { PendingChange } from './pendingChanges'
import { safeStorage } from './storage'

export interface ConfirmWindow {
  kind: 'commit' | 'import' | 'rollback' | 'restore'
  /** `Date.now()` timestamp of when VyOS undoes the change unless confirmed. */
  endsAt: number
  /** What to record as committed once confirmed (empty for a rollback). */
  changes: PendingChange[]
  /** After a reload: the paths (space-joined, never values) of committed
   * changes that are missing in `changes` because they contain a secret. */
  secretPaths?: string[]
  /** Whether to save right after confirming ("Commit & Save"). */
  alsoSave: boolean
  /** The mounted component offering the "Keep" button, or null when
   * that is up to the commit bar. */
  owner: string | null
  /** The user who started it has left, so nobody can confirm it here. */
  abandoned?: true
  /** VyOS rejected the change, but its timer runs, or can run if that isn't
   * `certain`. `error` is what VyOS said, missing after a reload. */
  failed?: { certain: boolean; error?: string }
}

/** What may be stored of committed changes: secrets only as paths. */
export function withoutSecrets({ changes, secretPaths = [] }: Pick<ConfirmWindow, 'changes' | 'secretPaths'>) {
  return {
    changes: changes.filter((c) => !carriesSecret(c.op)),
    secretPaths: [...secretPaths, ...changes.filter((c) => carriesSecret(c.op)).map((c) => c.op.path.join(' '))],
  }
}

interface ConfirmWindowState {
  window: ConfirmWindow | null
  open: (window: ConfirmWindow) => void
  close: () => void
  /** Hands the "Keep" button over to the commit bar when `owner` unmounts. */
  release: (owner: string) => void
  /** For when another user may be the next to use this tab: only blocks
   * further commits until VyOS has undone the change. `late` is the window of a
   * change whose answer came after its user had left. */
  abandon: (late?: Pick<ConfirmWindow, 'kind' | 'endsAt'>) => void
}

/**
 * The commit-confirm window this tab started and hasn't settled yet.
 * VyOS has a single timer for commit, import, rollback and restore, and some
 * releases apply a second commit even though they reject it while the
 * timer runs, so all of them check this before starting anything.
 * Stays set for a while after `endsAt` - see useCommitConfirm.
 * Kept in sessionStorage without secrets, so it survives a reload.
 */
export const useConfirmWindowStore = create<ConfirmWindowState>()(
  persist(
    (set) => ({
      window: null,
      open: (window) => set({ window }),
      close: () => set({ window: null }),
      release: (owner) =>
        set((state) => (state.window?.owner === owner ? { window: { ...state.window, owner: null } } : state)),
      abandon: (late) =>
        set((state) => {
          const window = late ?? state.window
          if (!window) return state
          const { kind, endsAt } = window
          return { window: { kind, endsAt, changes: [], alsoSave: false, owner: null, abandoned: true } }
        }),
    }),
    {
      name: 'vyos-client-confirm-window',
      storage: safeStorage(() => sessionStorage),
      partialize: ({ window }) => ({
        window:
          window === null || window.abandoned
            ? null
            : {
                ...window,
                ...withoutSecrets(window),
                // The error can quote a secret.
                failed: window.failed && { certain: window.failed.certain },
                // After a reload, the component that offered "Keep" is gone.
                owner: null,
              },
      }),
    },
  ),
)

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { carriesSecret } from '../lib/masking'
import { usePendingChangesStore, type PendingChange } from './pendingChanges'
import { safeStorage } from './storage'

interface UnsavedCommitState {
  /** Every change committed through this app since the last save,
   * newest last (append order, matching usePendingChangesStore's own
   * append-only `changes`). Empty means "nothing to save" - callers
   * should treat `committedChanges.length > 0` as the "there's an
   * unsaved commit" flag rather than keeping a separate boolean in
   * sync with it. */
  committedChanges: PendingChange[]
  /** The user whose list this is, stored with it: the browser is shared by
   * all tabs and users, while the session of a tab can end and another user
   * can sign in. Null for a list that an older version stored. */
  owner: string | null
  /** Called when `user` signs in: a list of someone else is dropped, as is
   * one without an owner unless this tab knows that `user` is the one who
   * made it (a reload after an update). */
  claim: (user: string, tabKnowsUser: boolean) => void
  /** Appends changes (typically the exact PendingChange[] that was
   * just committed, captured before usePendingChangesStore.clear())
   * to committedChanges - cumulative across multiple commits made
   * without an intervening save, so the shown list always reflects
   * everything currently un-saved, not just the most recent commit. */
  markCommitted: (changes: PendingChange[]) => void
  /** Clears committedChanges - called after a successful Save or
   * Rollback, and also exposed directly as a manual "Mark as saved"
   * dismiss for a flag that's gone stale (e.g. actually saved via the
   * CLI instead) - see this store's own doc comment below. */
  markSaved: () => void
}

/**
 * Tracks which commits made through this app have succeeded without a
 * subsequent Save - VyOS distinguishes "applied to the running
 * configuration" (commit) from "persisted to disk" (save), and
 * configuration that's only committed is silently lost on the next
 * reboot (see docs/architecture.md's "commit/save engine" section).
 *
 * VyOS's own REST API has no endpoint to answer "does the running
 * configuration differ from the saved one" - it exposes exactly ten
 * endpoints, none of them a config comparison, and the only way to
 * build one ourselves would mean diffing `show configuration
 * commands`'s flat set-command output against `show file
 * /config/config.boot`'s completely different curly-brace format,
 * which needs a real parser this app doesn't have. So this is
 * deliberately scoped to just what THIS app itself committed, not a
 * universal truth about the router's actual configuration state - a
 * commit made via the CLI, another session, or another browser is
 * invisible to it. PendingChangesBar.tsx's and PowerPage.tsx's copy is
 * worded accordingly ("committed... but not saved", never "your
 * configuration is unsaved"), and PowerPage.tsx's standalone Save and
 * Rollback buttons exist specifically so an operator can still act
 * proactively regardless of what this store does or doesn't know
 * about - including manually clearing a stale/incorrect state via
 * markSaved() without needing to re-save anything (e.g. after saving
 * via the CLI instead).
 *
 * Backed by localStorage - unlike usePendingChangesStore's
 * sessionStorage (deliberately tab-scoped, since a queued-but-not-yet-
 * committed change is a draft that shouldn't outlive the tab that
 * made it), this describes a real, standing fact about the router's
 * own state once a commit has actually succeeded, so it should
 * survive a reload or a full browser restart, not just navigation
 * within one tab.
 */
const STORAGE_KEY = 'vyos-client-unsaved-commit'

/** The list in localStorage, which other tabs may have changed since this tab
 * read it, if it is the one of `owner` (or has none, and `adoptUnowned`). */
function storedChanges(owner: string | null, adoptUnowned = false): PendingChange[] {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')?.state
    const storedOwner = stored?.owner ?? null
    return storedOwner === owner || (storedOwner === null && adoptUnowned) ? (stored?.committedChanges ?? []) : []
  } catch {
    return []
  }
}

/** What is stored, if it is the list of somebody other than `owner`. */
function storedByOther(owner: string | null): string | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    const storedOwner = JSON.parse(stored ?? 'null')?.state?.owner ?? null
    return storedOwner !== null && storedOwner !== owner ? stored : null
  } catch {
    return null
  }
}

export const useUnsavedCommitStore = create<UnsavedCommitState>()(
  persist(
    (set, get) => ({
      committedChanges: [],
      owner: null,
      // Other tabs commit, save and sign in too, so what is stored decides, by
      // its own owner and not by the one in memory, which can be older. Memory
      // only adds its entries with a secret (never stored), if they are the
      // user's.
      claim: (user, tabKnowsUser) =>
        set((state) => ({
          owner: user,
          committedChanges: [
            ...storedChanges(user, tabKnowsUser),
            ...(state.owner === user || (state.owner === null && tabKnowsUser)
              ? state.committedChanges.filter((c) => carriesSecret(c.op))
              : []),
          ],
        })),
      // Merges by id instead of rehydrating: a rehydrate would drop this
      // tab's in-memory secret entries, which partialize never stores.
      markCommitted: (changes) =>
        set((state) => {
          const known = new Set(state.committedChanges.map((c) => c.id))
          const fromOtherTabs = storedChanges(state.owner).filter((c) => !known.has(c.id))
          return { committedChanges: [...fromOtherTabs, ...state.committedChanges, ...changes] }
        }),
      markSaved: () => {
        // Somebody else can have signed in in another tab: their list stays.
        const others = storedByOther(get().owner)
        set({ committedChanges: [] })
        if (others !== null) localStorage.setItem(STORAGE_KEY, others)
      },
    }),
    {
      name: STORAGE_KEY,
      storage: safeStorage(() => localStorage, true),
      // Same reasoning as usePendingChangesStore's own partialize: a
      // committed change carrying a real secret value (password, PSK,
      // private key, ...) must never reach localStorage, even though
      // it already successfully committed - localStorage is a
      // browser-visible store with no reason to ever hold a plaintext
      // secret. This only affects what gets WRITTEN to storage; the
      // in-memory committedChanges this store's own state holds (what
      // PendingChangesBar.tsx actually renders) is untouched for as
      // long as the page stays loaded. A dropped entry simply won't
      // survive a reload - the "committed but not saved" bar/list
      // will undercount after one until re-committed, a safer failure
      // mode than persisting the real secret.
      partialize: (state) => ({
        owner: state.owner,
        committedChanges: state.committedChanges.filter((c) => !carriesSecret(c.op)),
      }),
    },
  ),
)

/** Moves changes from the queue to the unsaved commits, once it is certain
 * that they are active. */
export function recordCommitted({ changes, secretPaths }: { changes: PendingChange[]; secretPaths?: string[] }) {
  // Only what was committed: edits queued in the meantime stay pending.
  usePendingChangesStore.getState().removeMany(changes.map((c) => c.id))
  useUnsavedCommitStore.getState().markCommitted(changes)
  // After a reload, these are listed as lost, but they were committed.
  usePendingChangesStore.setState((state) => ({
    droppedSecretPaths: state.droppedSecretPaths.filter((path) => !secretPaths?.includes(path)),
  }))
}

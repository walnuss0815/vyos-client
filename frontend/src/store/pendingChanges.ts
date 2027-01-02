import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { commandOf, maskSecrets } from '../lib/describeChanges'
import { carriesSecret } from '../lib/masking'
import { randomHex } from '../lib/randomKeys'
import { changesBelow, changesDeleting, groupOf, type QueuedStatus } from '../lib/queuedRows'
import type { ConfigOp } from '../lib/vyosApi'
import { safeStorage } from './storage'

export interface PendingChange {
  id: string
  op: ConfigOp
  /** Human label for display in the review/diff panel, e.g.
   * "Firewall: WAN-IN rule 10" or "system host-name". Defaults to the
   * dotted path when a page doesn't supply anything more specific. */
  label: string
  /** The same for everything queued by one user action. */
  group?: string
  /** What the whole group does, for the commit bar, which otherwise
   * describes it from the config paths. Must not contain a secret. */
  summary?: { kind: QueuedStatus; text: string }
  /** Queued in the Config Tree, which takes any path: it isn't compared with
   * the options that the router has. */
  anyPath?: true
  /** A commit with it failed in a way that it can still be active, or become that
   * until then (`Date.now()`). */
  unsure?: number
}

type NewChange = Omit<PendingChange, 'id' | 'group'>

interface PendingChangesState {
  changes: PendingChange[]
  add: (change: NewChange) => void
  /** Like `add` for each of them, but stored only once: many are slow otherwise. */
  addAll: (changes: NewChange[]) => void
  /** Drops the change and everything queued together with it. */
  remove: (id: string) => void
  /** Drops just these changes, leaving anything queued since untouched. */
  removeMany: (ids: string[]) => void
  clear: () => void
  /** Paths (space-joined, never values) of secret-carrying changes that
   * were left out of sessionStorage (see partialize below) and so did
   * not survive a reload. A path is cleared once it is set again. */
  droppedSecretPaths: string[]
  dismissDroppedSecrets: () => void
}

/**
 * The single, shared changeset used by every editable page (Config
 * Tree, Firewall, DHCP). Nothing here is sent to the backend until the
 * user explicitly commits — this is genuinely the ONLY place edits
 * live before that point, which is what makes "no separate
 * server-side state management" true: durable configuration exists
 * only in VyOS, and in-progress edits exist only in this browser tab's
 * sessionStorage (cleared on logout, and naturally scoped to one
 * session/tab rather than shared across the app like a server-side
 * draft store would be).
 */
/** Finds the MOST RECENTLY queued op for exactly `path` (not a
 * descendant/ancestor - an exact match only), or undefined if none.
 * Path comparison via `.join(' ')`, the same stringification
 * PendingChangesBar.tsx already uses for display - simpler than a
 * generic array-equality helper for the short paths involved here.
 *
 * Recency matters: `changes` is an append-only log (add() never
 * removes/replaces an existing entry for the same path, even a
 * directly conflicting one - see that function's own doc comment for
 * why a blanket "one entry per path" dedup isn't safe here, since
 * VyOS multi-value leaves accumulate rather than replace on repeated
 * `set`s). So the same path can appear more than once, and only the
 * LAST one reflects what the user most recently asked for - e.g.
 * enable, then disable, then enable again queues `[set, delete,
 * set]`; only the final `set` should count. */
function latestPendingOp(changes: PendingChange[], path: string[]): ConfigOp | undefined {
  const target = path.join(' ')
  for (let i = changes.length - 1; i >= 0; i--) {
    if (changes[i].op.path.join(' ') === target) return changes[i].op
  }
  return undefined
}

/** The value `path` will have after commit: the latest queued `set`,
 * undefined after a queued delete, or `committed` if nothing is queued -
 * lets a control show what the user just picked. */
export function pendingValue(changes: PendingChange[], path: string[], committed?: string): string | undefined {
  const op = latestPendingOp(changes, path)
  if (!op) return committed
  return op.op === 'set' ? op.value : undefined
}

/** Whether the most recently queued op for exactly `path` is a `set`. */
export function hasPendingSet(changes: PendingChange[], path: string[]): boolean {
  return latestPendingOp(changes, path)?.op === 'set'
}

let group: string | null = null

/** An event handler runs without interruption, so whatever it queues comes
 * from the same user action. */
function currentGroup(): string {
  if (group === null) {
    group = randomHex(16)
    queueMicrotask(() => {
      group = null
    })
  }
  return group
}

const pathOf = ({ op }: NewChange) => op.path.join(' ')
const isDeletion = ({ op }: NewChange) => op.op === 'delete' && op.value === undefined

/** The state with more changes.
 *
 * Append-only apart from two narrow cases. A blanket "one entry
 * per path" dedup would be actively wrong for VyOS's multi-value
 * leaves (e.g. `service ssh port`),
 * where repeated `set path value` calls with different values
 * are cumulative, not replacing - deduping by path alone would
 * silently drop everything but the last value added. So:
 * - an op identical (op, path, value) to the immediately
 *   previous entry is ignored (a double click); older entries are
 *   never compared, so `delete, set, delete` stays three entries.
 * - a valueless `set <path>` (an "Enable X" click) whose latest
 *   queued op for that exact path is a valueless `delete` cancels
 *   that delete instead: `delete service ssh; set service ssh`
 *   would reset a committed service to defaults while the form
 *   still shows the old values.
 * Any reader needing "what does this path currently resolve to,
 * given possibly-conflicting queued ops" should look at the LAST
 * matching entry, not just whether one exists - see
 * latestPendingOp/hasPendingSet above. */
function withChanges(state: PendingChangesState, added: NewChange[]): Partial<PendingChangesState> {
  const changes = [...state.changes]
  // Searching the whole queue for each change is slow if there are thousands.
  const deleted = new Set(changes.filter(isDeletion).map(pathOf))
  const entered = new Set<string>()
  for (const change of added) {
    const { op } = change
    const target = pathOf(change)
    const prev = changes.at(-1)
    if (prev && prev.op.op === op.op && prev.op.value === op.value && pathOf(prev) === target) continue
    if (op.op === 'set' && op.value === undefined && deleted.has(target)) {
      const i = changes.findLastIndex((c) => pathOf(c) === target)
      if (i !== -1 && isDeletion(changes[i])) {
        changes.splice(i, 1)
        continue
      }
    }
    changes.push({ ...change, id: randomHex(16), group: currentGroup() })
    if (isDeletion(change)) deleted.add(target)
    if (op.value) entered.add(target)
  }
  return { changes, droppedSecretPaths: state.droppedSecretPaths.filter((p) => !entered.has(p)) }
}

export const usePendingChangesStore = create<PendingChangesState>()(
  persist(
    (set) => ({
      changes: [],
      add: (change) => set((state) => withChanges(state, [change])),
      addAll: (changes) => set((state) => withChanges(state, changes)),
      remove: (id) =>
        set((state) => {
          const target = state.changes.find((c) => c.id === id)
          return { changes: state.changes.filter((c) => !target || groupOf(c) !== groupOf(target)) }
        }),
      removeMany: (ids) =>
        set((state) => {
          const removed = new Set(ids)
          return { changes: state.changes.filter((c) => !removed.has(c.id)) }
        }),
      clear: () => set({ changes: [], droppedSecretPaths: [] }),
      droppedSecretPaths: [],
      dismissDroppedSecrets: () => set({ droppedSecretPaths: [] }),
    }),
    {
      name: 'vyos-client-pending-changes',
      storage: safeStorage(() => sessionStorage),
      // Never let a change carrying a real secret value (password,
      // PSK, private key, ... - see lib/masking.ts's shared
      // sensitive-fields.json) reach sessionStorage. Even though
      // sessionStorage is tab/session-scoped and cleared on logout,
      // it's still a browser-visible store (session restore, crash
      // recovery, some extensions can read it) with no reason to ever
      // hold a plaintext secret. This only affects what gets WRITTEN
      // to storage - the in-memory `changes` this store's own state
      // holds (what the review/diff panel and Commit actually read)
      // is untouched and keeps the real value for as long as the page
      // stays loaded. A dropped change simply won't survive a page
      // reload, requiring the user to re-queue it - a safer failure
      // mode than either persisting the real secret or silently
      // rehydrating it as a fake placeholder that could later get
      // committed as-is. A sensitive-path change with no value at all
      // (e.g. deleting a password leaf) has nothing to leak, so it's
      // kept. The dropped paths (no values) are stored instead, so the
      // bar can tell the user after a reload which changes need
      // re-entering.
      partialize: (state) => {
        const kept = state.changes.filter((c) => !carriesSecret(c.op))
        const dropped = state.changes.filter((c) => carriesSecret(c.op)).map((c) => c.op.path.join(' '))
        return { changes: kept, droppedSecretPaths: [...new Set([...state.droppedSecretPaths, ...dropped])] }
      },
    },
  ),
)

/** Queues what one user action does, such as submitting a form. `summary`
 * describes it in the commit bar. */
export function queueChanges(
  ops: ConfigOp[],
  { kind, text }: NonNullable<PendingChange['summary']>,
  options?: Pick<PendingChange, 'anyPath'>,
) {
  // Before it is stored: the summary outlives the secret, see partialize.
  const summary = { kind, text: maskSecrets(text, ops) }
  usePendingChangesStore.getState().addAll(ops.map((op) => ({ op, label: commandOf(op), summary, ...options })))
}

/** Queues the deletion of the node at `path`, called `target` in the commit
 * bar. A new node is dropped from the queue instead, and one that is already
 * queued for deletion is restored. `emptyParent` is deleted in any case,
 * unless the row is restored. */
export function toggleDeletion(
  queued: QueuedStatus | undefined,
  path: string[],
  target: string,
  emptyParent?: string[],
) {
  const { changes, removeMany } = usePendingChangesStore.getState()
  if (queued === 'deleted') removeMany(changesDeleting(changes, path))
  else if (queued === 'new') {
    removeMany(changesBelow(changes, path))
    const left = usePendingChangesStore.getState().changes
    if (emptyParent && changesDeleting(left, emptyParent).length === 0) {
      queueChanges([{ op: 'delete', path: emptyParent }], { kind: 'deleted', text: emptyParent.join(' ') })
    }
  } else {
    const paths = emptyParent ? [path, emptyParent] : [path]
    queueChanges(paths.map((path) => ({ op: 'delete', path })), { kind: 'deleted', text: target })
  }
}

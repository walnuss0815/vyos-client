import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { asArray, child, isRecord } from '../lib/configTree'
import { isMaskedPath } from '../lib/masking'
import { withoutSecrets } from './confirmWindow'
import type { PendingChange } from './pendingChanges'
import { safeStorage } from './storage'

export interface AppUpdate {
  /** The commit that replaced the container of this app. */
  changes: PendingChange[]
  /** After a reload, as in ConfirmWindow. */
  secretPaths?: string[]
  /** Whether "Commit & Save" was clicked. */
  alsoSave: boolean
  /** `Date.now()` timestamp of when the connection was lost. */
  since: number
}

interface AppUpdateState {
  update: AppUpdate | null
  start: (changes: PendingChange[], alsoSave: boolean) => void
  close: () => void
}

/**
 * A commit whose answer got lost because it replaced the container of this
 * app: VyOS answers only after the old container has stopped. AppUpdateBar
 * finishes it. Kept in sessionStorage without secrets, so it survives the
 * reload that a new certificate needs.
 */
export const useAppUpdateStore = create<AppUpdateState>()(
  persist(
    (set) => ({
      update: null,
      start: (changes, alsoSave) => set({ update: { changes, alsoSave, since: Date.now() } }),
      close: () => set({ update: null }),
    }),
    {
      name: 'vyos-client-app-update',
      storage: safeStorage(() => sessionStorage),
      partialize: ({ update }) => ({ update: update && { ...update, ...withoutSecrets(update) } }),
    },
  ),
)

function isImage({ op: { op, path } }: PendingChange): boolean {
  return op === 'set' && path.length === 4 && path[0] === 'container' && path[3] === 'image'
}

/** The last queued image of each container. */
function queuedImages(changes: PendingChange[]): Map<string, string | undefined> {
  return new Map(changes.filter(isImage).map(({ op }) => [op.path[2], op.value]))
}

/** Whether losing the answer to this commit can mean that it replaced this
 * app. Without `ownName`, the name of its container, any image counts. */
export function canReplaceApp(changes: PendingChange[], ownName?: string): boolean {
  const images = queuedImages(changes)
  return ownName ? images.has(ownName) : images.size > 0
}

export function hasOtherChanges(changes: PendingChange[]): boolean {
  return !changes.every(isImage)
}

/** Whether `container`, the config below that node, has the new images. */
export function isUpdateActive(changes: PendingChange[], container: unknown): boolean {
  const names = child(container, 'name')
  return isRecord(names) && [...queuedImages(changes)].every(([name, image]) => child(names[name], 'image') === image)
}

/** Whether all changes are active in `config`, the whole configuration. Only
 * looks at those that can be compared: not at secrets or their deletion, whose
 * new value is missing after a reload, and not at a change that a later one
 * overrides. */
export function isCommitActive(changes: PendingChange[], config: unknown): boolean {
  const isPrefix = (a: string[], b: string[]) => a.every((segment, i) => segment === b[i])
  return changes.every(({ op: { op, path, value } }, i) => {
    const overridden = changes.slice(i + 1).some((c) => isPrefix(c.op.path, path) || isPrefix(path, c.op.path))
    if (overridden || isMaskedPath(path)) return true
    const node = path.reduce(child, config)
    const isSet = value === undefined ? node !== undefined : asArray(node).includes(value) || child(node, value) !== undefined
    return op === 'delete' ? !isSet : isSet
  })
}

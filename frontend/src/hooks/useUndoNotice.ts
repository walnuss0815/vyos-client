import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { asString } from '../lib/configTree'
import { queuedConfig } from '../lib/queuedRows'
import { getConfigTree } from '../lib/vyosApi'
import { useConfirmWindowStore, type ConfirmWindow } from '../store/confirmWindow'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useUnsavedCommitStore } from '../store/unsavedCommit'

const ACTION_PATH = ['system', 'config-management', 'commit-confirm', 'action']

const KEEP = 'Keep the router as it is'

const REBOOT = {
  text: "If you don't confirm, the router reboots with the last saved configuration. Earlier unsaved commits are lost too.",
  short: "If you don't confirm, the router reboots and all unsaved commits are lost.",
  failed: (will: string) =>
    `The router ${will} still reboot with the last saved configuration. All unsaved commits are lost then.`,
  stop: 'Stop the reboot',
}
const RELOAD = {
  text: "If you don't confirm, VyOS restores the previous configuration without a reboot.",
  short: "If you don't confirm, VyOS restores the previous configuration without a reboot.",
  failed: (will: string) => `VyOS ${will} still restore the previous configuration, without a reboot.`,
  stop: KEEP,
}
const UNKNOWN = {
  text: "If you don't confirm, VyOS undoes the change. Unless configured otherwise, the router reboots for this.",
  short: "If you don't confirm, VyOS undoes the change, by default with a reboot.",
  failed: (will: string) =>
    `VyOS ${will} still undo the change. Unless configured otherwise, the router reboots for this.`,
  stop: KEEP,
}

/**
 * What this router does when a commit-confirm window runs out, as the full
 * text and a one-line version. `failed` and `stop` are the text and the button
 * for a change that failed. Undefined until its setting has been read, but never
 * while a window is open.
 *
 * VyOS goes by the setting as it is after the change that has to be
 * confirmed: a commit that switches it already follows the new value, and
 * for an import, a restore or a rollback it depends on the file. So it is read again
 * when a window opens. Before that, `kind` says what the window would be for.
 * Until the answer arrives, which takes until the undo if the change has cut off
 * the browser, the setting from before the change counts.
 */
export function useUndoNotice(kind: ConfirmWindow['kind'] = 'commit') {
  const open = useConfirmWindowStore((s) => s.window)
  const queue = usePendingChangesStore((s) => s.changes)
  const unsaved = useUnsavedCommitStore((s) => s.committedChanges)
  const { data, isPending, isError, isPlaceholderData } = useQuery({
    queryKey: ['config-tree', ...ACTION_PATH, open?.endsAt],
    queryFn: () => getConfigTree(ACTION_PATH),
    placeholderData: keepPreviousData,
  })

  if (isPending) return open ? UNKNOWN : undefined
  if (isError) return UNKNOWN
  if (!open || isPlaceholderData) {
    const of = open?.kind ?? kind
    const wasSwitched = unsaved.some(({ op }) => op.path.every((key, i) => key === ACTION_PATH[i]))
    if (of === 'import' || of === 'restore' || (of === 'rollback' && wasSwitched)) return UNKNOWN
  }

  const changes = open ? open.changes : kind === 'commit' ? queue : []
  const { action } = queuedConfig({ root: ACTION_PATH, tree: data.data ?? undefined, changes }).node(
    (value) => ({ action: asString(value) }),
    ACTION_PATH,
  )
  // VyOS reboots by default.
  if (action === undefined || action === 'reboot') return REBOOT
  return action === 'reload' ? RELOAD : UNKNOWN
}

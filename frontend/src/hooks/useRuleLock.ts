import { childEntries } from '../lib/configTree'
import { fullPath, get, startsWith } from '../lib/queuedRows'
import { isRuleMoveQueued } from '../lib/ruleOrder'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useQueuedConfig } from './useQueuedConfig'

/** What the queue means for moving and renumbering the rules at `path`, which
 * ends with `rule`. */
export function useRuleLock(path: string[]) {
  const { node, isFetching } = useQueuedConfig(path[0])
  const changes = usePendingChangesStore((s) => s.changes)
  const { rules } = node(
    (tree) => ({
      rules: childEntries(get({ [path[0]]: tree }, path.slice(0, -1)), 'rule').map(([number, raw]) => ({ number, raw })),
    }),
    path,
  )
  const isEdited = changes.some(
    ({ op }) => startsWith(op.path, path) || (op.op === 'delete' && startsWith(path, fullPath(op))),
  )

  return {
    path,
    /** The rules with everything below their nodes, in their order. */
    rules,
    /** They have new numbers in the queue, so they can't be changed until the commit. */
    moved: isRuleMoveQueued(path, changes),
    isEdited,
    // After a commit, the old numbers are shown until the new ones are loaded.
    canMove: !isEdited && !isFetching,
  }
}

export type RuleLock = ReturnType<typeof useRuleLock>

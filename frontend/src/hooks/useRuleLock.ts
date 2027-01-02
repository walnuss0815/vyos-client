import { childEntries } from '../lib/configTree'
import { fullPath, get, startsWith } from '../lib/queuedRows'
import { isRuleMoveQueued } from '../lib/ruleOrder'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useQueuedConfig } from './useQueuedConfig'

/** Whether the rules at `path`, which ends with `rule`, can be changed, moved and
 * renumbered now. */
export function useRuleLock(path: string[]) {
  const { node, lockReason, isFetching } = useQueuedConfig(path[0])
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

  const moved = isRuleMoveQueued(path, changes)

  return {
    path,
    /** The rules with everything below their nodes, in their order. */
    rules,
    /** They have new numbers in the queue. */
    moved,
    /** How many rules the commit writes again then. */
    rewritten: moved ? changes.filter(({ op }) => op.op === 'delete' && op.path.length === path.length + 1 && startsWith(op.path, path)).length : 0,
    lockReason,
    /** No rule can be added, changed or deleted: its number can be wrong. */
    locked: moved || lockReason !== undefined,
    isEdited,
    // These write whole rules, so not while newer ones can be on their way.
    canMove: !isEdited && !lockReason && !isFetching,
  }
}

export type RuleLock = ReturnType<typeof useRuleLock>

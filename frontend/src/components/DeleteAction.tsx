import { changesBelow, changesDeleting, type QueuedStatus } from '../lib/queuedRows'
import { usePendingChangesStore } from '../store/pendingChanges'
import RowAction from './RowAction'

interface DeleteActionProps {
  /** A row from queuedRows. */
  row: { queued?: QueuedStatus }
  /** The full config path of the row's own node. */
  path: string[]
  /** What the row is, such as "VRF mgmt". */
  target: string
}

/** The delete button of a DataTable row. A new row is dropped from the
 * queue, and a row queued for deletion gets an undo button instead. */
export default function DeleteAction({ row, path, target }: DeleteActionProps) {
  const add = usePendingChangesStore((s) => s.add)
  const removeMany = usePendingChangesStore((s) => s.removeMany)

  function onClick() {
    const { changes } = usePendingChangesStore.getState()
    if (row.queued === 'deleted') removeMany(changesDeleting(changes, path))
    else if (row.queued === 'new') removeMany(changesBelow(changes, path))
    else {
      add({
        op: { op: 'delete', path },
        label: `delete ${path.join(' ')}`,
        summary: { kind: 'deleted', text: target },
      })
    }
  }

  return <RowAction kind={row.queued === 'deleted' ? 'undo' : 'delete'} target={target} onClick={onClick} />
}

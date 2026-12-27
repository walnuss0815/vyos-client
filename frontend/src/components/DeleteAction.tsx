import type { QueuedStatus } from '../lib/queuedRows'
import { toggleDeletion } from '../store/pendingChanges'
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
  return (
    <RowAction
      kind={row.queued === 'deleted' ? 'undo' : 'delete'}
      target={target}
      onClick={() => toggleDeletion(row.queued, path, target)}
    />
  )
}

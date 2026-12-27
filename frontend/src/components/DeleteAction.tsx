import { useState } from 'react'
import type { QueuedStatus } from '../lib/queuedRows'
import { toggleDeletion } from '../store/pendingChanges'
import DeleteDialog from './DeleteDialog'
import RowAction from './RowAction'

interface DeleteActionProps {
  /** A row from queuedRows. */
  row: { queued?: QueuedStatus }
  /** The full config path of the row's own node. */
  path: string[]
  /** What the row is, such as "VRF mgmt". */
  target: string
  /** What stops working without it, such as access to this app. Asks first. */
  warning?: string
}

/** The delete button of a DataTable row. A new row is dropped from the
 * queue, and a row queued for deletion gets an undo button instead. */
export default function DeleteAction({ row, path, target, warning }: DeleteActionProps) {
  const [asking, setAsking] = useState(false)
  const asksFirst = warning && row.queued !== 'deleted' && row.queued !== 'new'

  function toggle() {
    setAsking(false)
    toggleDeletion(row.queued, path, target)
  }

  return (
    <>
      <RowAction
        kind={row.queued === 'deleted' ? 'undo' : 'delete'}
        target={target}
        onClick={asksFirst ? () => setAsking(true) : toggle}
      />
      {asking && warning && (
        <DeleteDialog target={target} warning={warning} onDelete={toggle} onClose={() => setAsking(false)} />
      )}
    </>
  )
}

import { useState } from 'react'
import type { QueuedStatus } from '../lib/queuedRows'
import { toggleDeletion } from '../store/pendingChanges'
import ConfirmDialog from './ConfirmDialog'
import RowAction from './RowAction'

interface DeleteActionProps {
  /** A row from queuedRows. */
  row: { queued?: QueuedStatus }
  /** The full config path of the row's own node. */
  path: string[]
  /** A node to delete too, because it is empty without the row. */
  emptyParent?: string[]
  /** What the row is, such as "VRF mgmt". */
  target: string
  /** What stops working without it, such as access to this app. Asks first. */
  warning?: string
  /** Also asks before a new row is dropped, if others in the queue need it. */
  warnNew?: boolean
  /** See RowAction. */
  disabled?: boolean
}

/** The delete button of a DataTable row. A new row is dropped from the
 * queue, and a row queued for deletion gets an undo button instead. */
export default function DeleteAction({ row, path, emptyParent, target, warning, warnNew, disabled }: DeleteActionProps) {
  const [asking, setAsking] = useState(false)
  // What the question was about can have another number afterwards.
  if (asking && disabled) setAsking(false)
  const asksFirst = warning && row.queued !== 'deleted' && (warnNew || row.queued !== 'new')

  function toggle() {
    setAsking(false)
    toggleDeletion(row.queued, path, target, emptyParent)
  }

  return (
    <>
      <RowAction
        kind={row.queued === 'deleted' ? 'undo' : 'delete'}
        target={target}
        disabled={disabled}
        onClick={asksFirst ? () => setAsking(true) : toggle}
      />
      {asking && warning && (
        <ConfirmDialog action="Delete" target={target} warning={warning} onConfirm={toggle} onClose={() => setAsking(false)} />
      )}
    </>
  )
}

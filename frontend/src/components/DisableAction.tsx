import { useState } from 'react'
import type { QueuedStatus } from '../lib/queuedRows'
import { queueChanges } from '../store/pendingChanges'
import ConfirmDialog from './ConfirmDialog'
import RowAction from './RowAction'

interface DisableActionProps {
  /** A row from queuedRows. */
  row: { disabled: boolean; queued?: QueuedStatus }
  /** The full config path of the row's own node. */
  path: string[]
  /** The option that disables it. */
  option?: string
  /** What the row is, such as "DHCP network LAN". */
  target: string
  /** What stops working while it is disabled, such as access to this app. Asks first. */
  warning?: string
  /** See RowAction. */
  locked?: boolean
}

/** Disables or enables a row of a DataTable without opening its form. */
export default function DisableAction({
  row: { disabled, queued },
  path,
  option = 'disable',
  target,
  warning,
  locked,
}: DisableActionProps) {
  const [asking, setAsking] = useState(false)
  // What the question was about can have another number afterwards.
  if (asking && (locked || disabled || queued === 'deleted')) setAsking(false)
  if (queued === 'deleted') return null

  function toggle() {
    setAsking(false)
    queueChanges([{ op: disabled ? 'delete' : 'set', path: [...path, option] }], {
      kind: 'changed',
      text: `${target}: ${disabled ? 'enable' : 'disable'}`,
    })
  }

  return (
    <>
      <RowAction
        kind={disabled ? 'enable' : 'disable'}
        target={target}
        disabled={locked}
        onClick={warning && !disabled && queued !== 'new' ? () => setAsking(true) : toggle}
      />
      {asking && warning && (
        <ConfirmDialog
          action="Disable"
          target={target}
          warning={warning}
          onConfirm={toggle}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  )
}

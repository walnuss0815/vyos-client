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
  /** What the option is set to, if it isn't a flag, such as `mode` to `disable`. Enabling deletes the option. */
  value?: string
  /** What the row is, such as "DHCP network LAN". */
  target: string
  /** What stops working while it is disabled, such as access to this app. Asks first. */
  warning?: string
  /** What stops working once it is enabled, such as by a rule that blocks. Asks first. */
  enableWarning?: string
  /** See RowAction. */
  locked?: boolean
}

/** Disables or enables a row of a DataTable without opening its form. */
export default function DisableAction({
  row: { disabled, queued },
  path,
  option = 'disable',
  value,
  target,
  warning,
  enableWarning,
  locked,
}: DisableActionProps) {
  const kind = disabled ? 'enable' : 'disable'
  const question = disabled ? enableWarning : warning
  const [asking, setAsking] = useState<typeof kind>()
  // What the question was about can have another number afterwards.
  if (asking && (locked || asking !== kind || queued === 'deleted')) setAsking(undefined)
  if (queued === 'deleted') return null

  function toggle() {
    setAsking(undefined)
    queueChanges([disabled ? { op: 'delete', path: [...path, option] } : { op: 'set', path: [...path, option], value }], {
      kind: 'changed',
      text: `${target}: ${kind}`,
    })
  }

  return (
    <>
      <RowAction
        kind={kind}
        target={target}
        disabled={locked}
        // A new row isn't on the router yet, so nothing is cut by disabling it.
        onClick={question && !(queued === 'new' && !disabled) ? () => setAsking(kind) : toggle}
      />
      {asking && question && (
        <ConfirmDialog
          action={disabled ? 'Enable' : 'Disable'}
          target={target}
          warning={question}
          onConfirm={toggle}
          onClose={() => setAsking(undefined)}
        />
      )}
    </>
  )
}

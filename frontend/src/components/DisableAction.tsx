import type { QueuedStatus } from '../lib/queuedRows'
import { queueChanges } from '../store/pendingChanges'
import RowAction from './RowAction'

interface DisableActionProps {
  /** A row from queuedRows. */
  row: { disabled: boolean; queued?: QueuedStatus }
  /** The full config path of the row's own node. It has a `disable` option. */
  path: string[]
  /** What the row is, such as "DHCP network LAN". */
  target: string
  /** See RowAction. */
  locked?: boolean
}

/** Disables or enables a row of a DataTable without opening its form. */
export default function DisableAction({ row: { disabled, queued }, path, target, locked }: DisableActionProps) {
  if (queued === 'deleted') return null
  return (
    <RowAction
      kind={disabled ? 'enable' : 'disable'}
      target={target}
      disabled={locked}
      onClick={() =>
        queueChanges([{ op: disabled ? 'delete' : 'set', path: [...path, 'disable'] }], {
          kind: 'changed',
          text: `${target}: ${disabled ? 'enable' : 'disable'}`,
        })
      }
    />
  )
}

import { ActionIcon, Tooltip } from '@mantine/core'
import IconArrowBackUp from '@tabler/icons-react/icons/IconArrowBackUp'
import IconPencil from '@tabler/icons-react/icons/IconPencil'
import IconTrash from '@tabler/icons-react/icons/IconTrash'

const KINDS = {
  edit: { label: 'Edit', icon: IconPencil },
  delete: { label: 'Delete', icon: IconTrash },
  undo: { label: 'Restore', icon: IconArrowBackUp },
}

interface RowActionProps {
  kind: keyof typeof KINDS
  /** What the row is, such as "VRF mgmt". Tells the buttons of a table
   * apart for screen readers. */
  target: string
  onClick: () => void
}

/** An icon button at the end of a DataTable row. */
export default function RowAction({ kind, target, onClick }: RowActionProps) {
  const { label, icon: Icon } = KINDS[kind]
  return (
    <Tooltip label={label}>
      <ActionIcon aria-label={`${label} ${target}`} onClick={onClick}>
        <Icon aria-hidden size={16} stroke={1.75} />
      </ActionIcon>
    </Tooltip>
  )
}

import { ActionIcon, Tooltip } from '@mantine/core'
import IconArrowBackUp from '@tabler/icons-react/icons/IconArrowBackUp'
import IconDownload from '@tabler/icons-react/icons/IconDownload'
import IconEye from '@tabler/icons-react/icons/IconEye'
import IconEyeOff from '@tabler/icons-react/icons/IconEyeOff'
import IconPencil from '@tabler/icons-react/icons/IconPencil'
import IconPlus from '@tabler/icons-react/icons/IconPlus'
import IconStar from '@tabler/icons-react/icons/IconStar'
import IconTrash from '@tabler/icons-react/icons/IconTrash'

const KINDS = {
  add: { label: 'Add to', icon: IconPlus },
  edit: { label: 'Edit', icon: IconPencil },
  delete: { label: 'Delete', icon: IconTrash },
  undo: { label: 'Restore', icon: IconArrowBackUp },
  pull: { label: 'Pull', icon: IconDownload },
  default: { label: 'Set as default', icon: IconStar },
  reveal: { label: 'Reveal', icon: IconEye },
  hide: { label: 'Hide', icon: IconEyeOff },
}

interface RowActionProps {
  kind: keyof typeof KINDS
  /** What the row is, such as "VRF mgmt". Tells the buttons of a table
   * apart for screen readers. */
  target: string
  onClick: () => void
  /** Shows a loader and ignores clicks. */
  loading?: boolean
}

/** An icon button at the end of a DataTable row. */
export default function RowAction({ kind, target, onClick, loading }: RowActionProps) {
  const { label, icon: Icon } = KINDS[kind]
  return (
    <Tooltip label={label}>
      <ActionIcon aria-label={`${label} ${target}`} onClick={onClick} loading={loading}>
        <Icon aria-hidden size={16} stroke={1.75} />
      </ActionIcon>
    </Tooltip>
  )
}

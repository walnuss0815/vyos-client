import { ActionIcon, Tooltip } from '@mantine/core'
import IconArrowBackUp from '@tabler/icons-react/icons/IconArrowBackUp'
import IconArrowDown from '@tabler/icons-react/icons/IconArrowDown'
import IconArrowUp from '@tabler/icons-react/icons/IconArrowUp'
import IconDownload from '@tabler/icons-react/icons/IconDownload'
import IconEye from '@tabler/icons-react/icons/IconEye'
import IconEyeOff from '@tabler/icons-react/icons/IconEyeOff'
import IconPencil from '@tabler/icons-react/icons/IconPencil'
import IconPlayerPause from '@tabler/icons-react/icons/IconPlayerPause'
import IconPlayerPlay from '@tabler/icons-react/icons/IconPlayerPlay'
import IconPlus from '@tabler/icons-react/icons/IconPlus'
import IconStar from '@tabler/icons-react/icons/IconStar'
import IconTrash from '@tabler/icons-react/icons/IconTrash'
import { useLayoutEffect, useRef } from 'react'
import { keepFocusVisible } from '../hooks/useReturnFocus'
import { FocusableButton } from './BusyButton'

const KINDS = {
  add: { label: 'Add to', icon: IconPlus },
  edit: { label: 'Edit', icon: IconPencil },
  delete: { label: 'Delete', icon: IconTrash },
  disable: { label: 'Disable', icon: IconPlayerPause },
  enable: { label: 'Enable', icon: IconPlayerPlay },
  undo: { label: 'Restore', icon: IconArrowBackUp },
  pull: { label: 'Pull', icon: IconDownload },
  download: { label: 'Download', icon: IconDownload },
  default: { label: 'Set as default', icon: IconStar },
  reveal: { label: 'Reveal', icon: IconEye },
  up: { label: 'Move up', icon: IconArrowUp },
  down: { label: 'Move down', icon: IconArrowDown },
  hide: { label: 'Hide', icon: IconEyeOff },
}

interface RowActionProps {
  kind: keyof typeof KINDS
  /** Such as "Set as default boot", if the label of the kind is not clear enough. */
  label?: string
  /** What the row is, such as "VRF mgmt". Tells the buttons of a table
   * apart for screen readers. */
  target: string
  onClick: () => void
  /** Shows a loader and ignores clicks. */
  loading?: boolean
  /** Tell the user why, unless it is obvious. */
  disabled?: boolean
}

/** An icon button at the end of a DataTable row. */
export default function RowAction({ kind, label = KINDS[kind].label, target, onClick, loading, disabled }: RowActionProps) {
  const { icon: Icon } = KINDS[kind]
  const button = useRef<HTMLButtonElement>(null)

  // A new row that is deleted goes together with its button. The next tick is
  // after that, and after whatever else wants to have the focus.
  useLayoutEffect(() => {
    const element = button.current
    return () => {
      if (element && element === document.activeElement) queueMicrotask(keepFocusVisible)
    }
  }, [])

  return (
    <Tooltip label={label}>
      <ActionIcon
        component={FocusableButton}
        ref={button}
        aria-label={`${label} ${target}`}
        onClick={disabled ? undefined : onClick}
        loading={loading}
        // Unlike `disabled`, this keeps the focus on the button.
        data-disabled={disabled || undefined}
        aria-disabled={disabled || undefined}
        bg={disabled ? 'transparent' : undefined}
        opacity={disabled ? 0.4 : undefined}
      >
        <Icon aria-hidden size={16} stroke={1.75} />
      </ActionIcon>
    </Tooltip>
  )
}

import { ActionIcon, Tooltip } from '@mantine/core'

const KINDS = {
  edit: {
    label: 'Edit',
    icon: 'M12.5 4.5l3 3M4 16l.8-3.7 8.7-8.7a1.5 1.5 0 0 1 2.1 0l.8.8a1.5 1.5 0 0 1 0 2.1l-8.7 8.7L4 16Z',
  },
  delete: {
    label: 'Delete',
    icon: 'M4 5.5h12M8 5.5V4h4v1.5M5.5 5.5l.6 10.5h7.8l.6-10.5M8.5 8.5v4.5M11.5 8.5v4.5',
  },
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
  const { label, icon } = KINDS[kind]
  return (
    <Tooltip label={label}>
      <ActionIcon aria-label={`${label} ${target}`} onClick={onClick}>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          width={16}
        >
          <path d={icon} />
        </svg>
      </ActionIcon>
    </Tooltip>
  )
}

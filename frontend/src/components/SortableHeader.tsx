import { Table, UnstyledButton } from '@mantine/core'
import { useId } from 'react'
import type { SortDirection } from '../lib/sortable'
import InfoTooltip from './InfoTooltip'

interface SortableHeaderProps {
  label: string
  /** Behind an (i) beside the button, so that the button's name stays the label. */
  help?: string
  active: boolean
  direction: SortDirection
  onClick: () => void
}

/** The header of a column that sorts the table. */
export default function SortableHeader({ label, help, active, direction, onClick }: SortableHeaderProps) {
  const id = useId()
  return (
    <Table.Th
      aria-labelledby={help ? id : undefined}
      aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <span className="flex items-center gap-1">
        <UnstyledButton
          onClick={onClick}
          fz="inherit"
          fw="inherit"
          c={active ? undefined : 'dimmed'}
          className="flex items-center gap-1"
        >
          <span id={id}>{label}</span>
          <span className="w-2.5 text-[10px] leading-none" aria-hidden="true">
            {active ? (direction === 'asc' ? '▲' : '▼') : ''}
          </span>
        </UnstyledButton>
        {help && <InfoTooltip text={help} />}
      </span>
    </Table.Th>
  )
}

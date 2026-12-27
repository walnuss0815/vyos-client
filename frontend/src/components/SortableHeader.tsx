import { Table, UnstyledButton } from '@mantine/core'
import type { SortDirection } from '../lib/sortable'

interface SortableHeaderProps {
  label: string
  active: boolean
  direction: SortDirection
  onClick: () => void
}

/** The header of a column that sorts the table. */
export default function SortableHeader({ label, active, direction, onClick }: SortableHeaderProps) {
  return (
    <Table.Th aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <UnstyledButton
        onClick={onClick}
        fz="inherit"
        fw="inherit"
        c={active ? undefined : 'dimmed'}
        className="flex items-center gap-1"
      >
        {label}
        <span className="w-2.5 text-[10px] leading-none" aria-hidden="true">
          {active ? (direction === 'asc' ? '▲' : '▼') : ''}
        </span>
      </UnstyledButton>
    </Table.Th>
  )
}

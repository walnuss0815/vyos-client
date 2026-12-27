import { Group, Paper, Stack, Table, Text } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import type { ReactNode } from 'react'
import { useSort } from '../hooks/useSort'
import { sortRows } from '../lib/sortable'
import type { Queued } from '../lib/queuedRows'
import QueuedBadge from './QueuedBadge'
import SortableHeader from './SortableHeader'

export interface Column<T> {
  label: string
  render: (row: T) => ReactNode
  /** Makes the column sortable. */
  compare?: (a: T, b: T) => number
  /** For values as they are in the configuration: names, addresses, … */
  mono?: boolean
}

const QUEUED_LABELS = { new: 'New', changed: 'Changed', deleted: 'To be deleted' }

interface DataTableProps<T> {
  /** Rows from queuedRows get a badge if a queued change affects them. */
  rows: Queued<T>[]
  rowKey: (row: T) => string
  /** The first column is the row's name. It can also render badges, which
   * are placed next to it. If it is sortable, the table starts sorted by
   * it, otherwise in the order of `rows`. */
  columns: Column<T>[]
  /** RowActions at the end of the row. */
  actions?: (row: Queued<T>) => ReactNode
  /** Shown instead of rows, such as "No VRFs yet." */
  empty: string
  /** The page's add button, shown below `empty`. */
  emptyAction?: ReactNode
}

/** A table that moves all columns but the first below the name when the
 * screen is narrow. */
export default function DataTable<T>({ rows, rowKey, columns, actions, empty, emptyAction }: DataTableProps<T>) {
  // Not `visibleFrom`: that would put every value on the page twice.
  const narrow = useMediaQuery('(max-width: 61.99em)', false, { getInitialValueInEffect: false })
  const [nameColumn, ...details] = columns
  const { sort, toggle } = useSort(nameColumn.label)

  const compare = columns.find((column) => column.label === sort.column)?.compare
  const sorted = compare ? sortRows(rows, sort.direction, compare) : rows
  const shown = narrow ? [nameColumn] : columns

  return (
    <Paper withBorder style={{ overflowX: 'auto' }}>
      <Table highlightOnHover={rows.length > 0} verticalSpacing={6} horizontalSpacing="sm">
        <Table.Thead>
          <Table.Tr>
            {shown.map((column) =>
              column.compare ? (
                <SortableHeader
                  key={column.label}
                  label={column.label}
                  active={sort.column === column.label}
                  direction={sort.direction}
                  onClick={() => toggle(column.label)}
                />
              ) : (
                <Table.Th key={column.label}>{column.label}</Table.Th>
              ),
            )}
            {actions && (
              <Table.Th w={1}>
                <span className="sr-only">Actions</span>
              </Table.Th>
            )}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {sorted.map((row) => (
            <Table.Tr key={rowKey(row)} c={row.queued === 'deleted' ? 'dimmed' : undefined}>
              <Table.Td ff={nameColumn.mono ? 'monospace' : undefined}>
                <Group gap={6} style={{ overflowWrap: 'anywhere' }}>
                  {row.queued === 'deleted' ? (
                    <Group gap={6} td="line-through">
                      {nameColumn.render(row)}
                    </Group>
                  ) : (
                    nameColumn.render(row)
                  )}
                  {row.queued && <QueuedBadge kind={row.queued}>{QUEUED_LABELS[row.queued]}</QueuedBadge>}
                </Group>
                {narrow &&
                  details.map((column) => (
                    <Text key={column.label} size="xs" c="dimmed" ff="text" style={{ overflowWrap: 'anywhere' }}>
                      {column.label}:{' '}
                      <Text span inherit ff={column.mono ? 'monospace' : undefined}>
                        {column.render(row)}
                      </Text>
                    </Text>
                  ))}
              </Table.Td>
              {!narrow &&
                details.map((column) => (
                  <Table.Td
                    key={column.label}
                    ff={column.mono ? 'monospace' : undefined}
                    fz={column.mono ? 'xs' : undefined}
                  >
                    {column.render(row)}
                  </Table.Td>
                ))}
              {actions && (
                <Table.Td>
                  <Group gap={2} justify="flex-end" wrap="nowrap">
                    {actions(row)}
                  </Group>
                </Table.Td>
              )}
            </Table.Tr>
          ))}
          {rows.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={shown.length + (actions ? 1 : 0)} py="lg">
                <Stack align="center" gap="sm" c="dimmed">
                  {empty}
                  {emptyAction}
                </Stack>
              </Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>
    </Paper>
  )
}

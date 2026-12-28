import { Group, Paper, Stack, Table, Text, type TableTrProps } from '@mantine/core'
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
  /** Stays a column of its own on a narrow screen. For short columns before
   * the name, such as a rule's number. */
  fixed?: boolean
}

interface DataTableProps<T> {
  /** Rows from queuedRows get a badge if a queued change affects them. */
  rows: Queued<T>[]
  rowKey: (row: T) => string
  /** The first column that isn't `fixed` is the row's name. If it is
   * sortable, the table starts sorted by it, otherwise in the order of
   * `rows`. */
  columns: Column<T>[]
  /** Shown next to the name, such as a "Disabled" badge. */
  badges?: (row: Queued<T>) => ReactNode
  /** RowActions at the end of the row. */
  actions?: (row: Queued<T>) => ReactNode
  /** Shown instead of rows, such as "No VRFs yet." */
  empty: string
  /** The page's add button, shown below `empty`. */
  emptyAction?: ReactNode
  /** Leaves out the frame, for a table inside a card. */
  embedded?: boolean
  /** The label of the column to sort by at first, if not by the name. */
  sortedBy?: string
  /** Starts with the highest value, for example the most memory. */
  sortedDescending?: boolean
  /** Shows only the first rows in the chosen order, because thousands of
   * rows make the page unusable. Tell the user about it. */
  limit?: number
  /** Attributes of a row, for example to drop something on it. `index` is its
   * place in the table. */
  rowProps?: (index: number) => TableTrProps
}

/** A table that moves the columns after the name below it when the screen is
 * narrow. */
export default function DataTable<T>({
  rows,
  rowKey,
  columns,
  badges,
  actions,
  empty,
  emptyAction,
  embedded,
  sortedBy,
  sortedDescending,
  limit,
  rowProps,
}: DataTableProps<T>) {
  // Not `visibleFrom`: that would put every value on the page twice.
  const narrow = useMediaQuery('(max-width: 61.99em)', false, { getInitialValueInEffect: false })
  const fixed = columns.filter((column) => column.fixed)
  const [nameColumn, ...details] = columns.filter((column) => !column.fixed)
  const { sort, toggle } = useSort(sortedBy ?? nameColumn.label, sortedDescending ? 'desc' : 'asc')

  const compare = columns.find((column) => column.label === sort.column)?.compare
  const sorted = compare ? sortRows(rows, sort.direction, compare) : rows
  const shown = [...fixed, nameColumn, ...(narrow ? [] : details)]

  return (
    <Paper withBorder={!embedded} style={{ overflowX: 'auto' }}>
      <Table highlightOnHover={rows.length > 0} verticalSpacing={6} horizontalSpacing="xs">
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
          {sorted.slice(0, limit).map((row, index) => (
            <Table.Tr
              key={rowKey(row)}
              c={row.queued === 'deleted' ? 'dimmed' : undefined}
              {...rowProps?.(index)}
            >
              {fixed.map((column) => (
                <ValueCell key={column.label} column={column} row={row} />
              ))}
              <Table.Td ff={nameColumn.mono ? 'monospace' : undefined}>
                <Group gap={6} style={{ overflowWrap: 'anywhere' }}>
                  {row.queued === 'deleted' ? (
                    <Text span inherit td="line-through">
                      {nameColumn.render(row)}
                    </Text>
                  ) : (
                    nameColumn.render(row)
                  )}
                  {badges?.(row)}
                  {row.queued && <QueuedBadge kind={row.queued} />}
                </Group>
                {narrow &&
                  details.map((column) => {
                    const value = column.render(row)
                    if (!value && value !== 0) return null
                    return (
                      <Text key={column.label} size="xs" c="dimmed" ff="text" style={{ overflowWrap: 'anywhere' }}>
                        {column.label}:{' '}
                        <Text span inherit ff={column.mono ? 'monospace' : undefined}>
                          {value}
                        </Text>
                      </Text>
                    )
                  })}
              </Table.Td>
              {!narrow && details.map((column) => <ValueCell key={column.label} column={column} row={row} />)}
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
              <Table.Td colSpan={shown.length + (actions ? 1 : 0)} py={embedded ? 'xs' : 'lg'}>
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

function ValueCell<T>({ column, row }: { column: Column<T>; row: T }) {
  return (
    <Table.Td
      w={column.fixed ? 1 : undefined}
      ff={column.mono ? 'monospace' : undefined}
      fz={column.mono ? 'xs' : undefined}
    >
      {column.render(row)}
    </Table.Td>
  )
}

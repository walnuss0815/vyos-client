import { Box, Group, Paper, Stack, Table, Text, type TableTrProps } from '@mantine/core'
import { useId, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import { useSort } from '../hooks/useSort'
import { sortRows } from '../lib/sortable'
import type { Queued } from '../lib/queuedRows'
import InfoTooltip from './InfoTooltip'
import QueuedBadge from './QueuedBadge'
import SortableHeader from './SortableHeader'

export interface Column<T> {
  label: string
  render: (row: T) => ReactNode
  /** An explanation behind an (i) next to the title. Not for what the title
   * says already. */
  help?: string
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
  /** Attributes of a row, for example to drop something on it. */
  rowProps?: (row: Queued<T>) => TableTrProps
}

/** A table that moves the columns after the name below it when they don't fit
 * next to each other: by the width of the table, not of the screen. */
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
  const fixed = columns.filter((column) => column.fixed)
  const [nameColumn, ...details] = columns.filter((column) => !column.fixed)
  const { sort, toggle } = useSort(sortedBy ?? nameColumn.label, sortedDescending ? 'desc' : 'asc')
  const { frame, probe, layout, actionsWidth } = useLayout(fixed.length)

  const compare = columns.find((column) => column.label === sort.column)?.compare
  const sorted = compare ? sortRows(rows, sort.direction, compare) : rows

  // Not `visibleFrom`: that would put every value on the page twice. The copy
  // for measuring (`isProbe`) is for a moment only, and has no buttons.
  const table = (layout: (typeof LAYOUTS)[number], isProbe = false) => {
    const narrow = layout !== 'columns'
    const shown = [...fixed, nameColumn, ...(narrow ? [] : details)]
    return (
      <Table highlightOnHover={rows.length > 0 && !isProbe} verticalSpacing={6} horizontalSpacing="xs">
        <Table.Thead>
          <Table.Tr>
            {shown.map((column) =>
              column.compare ? (
                <SortableHeader
                  key={column.label}
                  label={column.label}
                  help={column.help}
                  active={sort.column === column.label}
                  direction={sort.direction}
                  onClick={() => toggle(column.label)}
                />
              ) : (
                <PlainHeader key={column.label} label={column.label} help={column.help} />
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
          {sorted.slice(0, limit).map((row) => (
            <Table.Tr
              key={rowKey(row)}
              c={row.queued === 'deleted' ? 'dimmed' : undefined}
              {...(isProbe ? undefined : rowProps?.(row))}
            >
              {fixed.map((column) => (
                <ValueCell key={column.label} column={column} row={row} />
              ))}
              <Table.Td ff={nameColumn.mono ? 'monospace' : undefined}>
                <Group gap={6}>
                  <Text
                    span
                    inherit
                    td={row.queued === 'deleted' ? 'line-through' : undefined}
                    style={{
                      ...NAME_PARTS,
                      ...(layout === 'wrapped' ? { overflowWrap: 'anywhere' } : { whiteSpace: 'nowrap' }),
                    }}
                  >
                    {nameColumn.render(row)}
                  </Text>
                  {badges?.(row)}
                  {row.queued && <QueuedBadge kind={row.queued} />}
                </Group>
                {narrow && (
                  <Box
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(min(270px, 100%), 1fr))',
                      columnGap: 16,
                    }}
                  >
                    {details.map((column) => {
                      const value = column.render(row)
                      if (!value && value !== 0) return null
                      return (
                        <Text key={column.label} size="xs" c="dimmed" ff="text" style={{ overflowWrap: 'anywhere' }}>
                          {column.label}
                          {column.help && (
                            <>
                              {' '}
                              <InfoTooltip text={column.help} />
                            </>
                          )}
                          :{' '}
                          <Text span inherit ff={column.mono ? 'monospace' : undefined}>
                            {value}
                          </Text>
                        </Text>
                      )
                    })}
                  </Box>
                )}
              </Table.Td>
              {!narrow && details.map((column) => <ValueCell key={column.label} column={column} row={row} />)}
              {actions && (
                <Table.Td>
                  <Group gap={2} justify="flex-end" wrap="nowrap">
                    {isProbe ? <span style={{ display: 'block', width: actionsWidth }} /> : actions(row)}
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
    )
  }

  return (
    <Paper ref={frame} withBorder={!embedded} style={{ overflowX: 'auto' }}>
      {table(layout)}
      {actionsWidth !== undefined && (
        // Out of the flow, so that it has no effect on the page and its height.
        <div ref={probe} aria-hidden inert style={PROBE}>
          {table('columns', true)}
        </div>
      )}
    </Paper>
  )
}

/** The parts of a name, such as a badge and a text, are items with a gap
 * between them, as in a `Group`. */
const NAME_PARTS = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 } as const

const PROBE = {
  position: 'fixed',
  top: 0,
  left: 0,
  width: 0,
  height: 0,
  overflow: 'hidden',
  visibility: 'hidden',
  pointerEvents: 'none',
} as const

const LAYOUTS = ['columns', 'compact', 'wrapped'] as const

/** The first layout that doesn't make the table scroll sideways: the columns,
 * then the details below the name, then names that may wrap.
 *
 * What the user sees is never switched to find out: a table that shows
 * columns is measured as it is. Once it is compact, a table that changed
 * (by its text, its actions or the width of its frame) gets a hidden copy with the columns
 * for one render, and the copy is measured. Switching to the columns on
 * a guess would make the page jump, and rebuild the details, with the focus
 * and the open (i) in them.
 *
 * If the header that has the focus goes, the focus moves to the header of the
 * name, which comes after the `fixedColumns`. */
function useLayout(fixedColumns: number) {
  const frame = useRef<HTMLDivElement>(null)
  const probe = useRef<HTMLDivElement>(null)
  const [level, setLevel] = useState(0)
  // Set while the copy is there: the width of the actions, which the copy leaves empty.
  const [actionsWidth, setActionsWidth] = useState<number>()
  const [, wake] = useReducer((count: number) => count + 1, 0)
  const lostFocus = useRef(false)
  const width = useRef(0)
  // What the table showed when its columns didn't fit.
  const shown = useRef<string | undefined>(undefined)

  // After every render, for it reads what the render made.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const element = frame.current
    if (!element) return
    width.current = element.clientWidth
    if (actionsWidth !== undefined) {
      const columns = probe.current?.querySelector('table')
      // oxlint-disable-next-line react/set-state-in-effect -- the copy is measured once, and goes
      setActionsWidth(undefined)
      if (columns && Math.round(columns.getBoundingClientRect().width) <= element.clientWidth) setLevel(0)
      else if (level === 2) setLevel(1) // The details may fit by now.
    } else if (element.scrollWidth > element.clientWidth && level < LAYOUTS.length - 1) {
      if (element.querySelector('thead')?.contains(document.activeElement)) lostFocus.current = true
      setLevel(level + 1)
    } else if (level === 0) {
      shown.current = undefined
    } else {
      // The actions have no text, and all rows give them the same width.
      const actions = element.querySelector('tbody td:last-child > div')?.getBoundingClientRect().width ?? 0
      const now = `${element.clientWidth} ${actions} ${element.textContent}`
      if (shown.current !== undefined && shown.current !== now) {
        setActionsWidth(actions)
      }
      shown.current = now
    }
  })

  useLayoutEffect(() => {
    if (!lostFocus.current) return
    lostFocus.current = false
    const element = frame.current
    if (!element?.contains(document.activeElement)) {
      element?.querySelector<HTMLElement>(`thead th:nth-child(${fixedColumns + 1}) button`)?.focus()
    }
  }, [level, fixedColumns])

  useLayoutEffect(() => {
    const element = frame.current
    if (!element) return
    // After the frame, so that a change of layout can't trigger its own
    // observer in the same one. A render that came first has seen the width.
    let pending = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(pending)
      pending = requestAnimationFrame(() => element.clientWidth !== width.current && wake())
    })
    observer.observe(element)
    return () => {
      cancelAnimationFrame(pending)
      observer.disconnect()
    }
  }, [])

  return { frame, probe, layout: LAYOUTS[level], actionsWidth }
}

/** The header of a column that doesn't sort. The (i) stays out of its name. */
function PlainHeader({ label, help }: { label: string; help?: string }) {
  const id = useId()
  if (!help) return <Table.Th>{label}</Table.Th>
  return (
    <Table.Th aria-labelledby={id}>
      <span className="flex items-center gap-1">
        <span id={id}>{label}</span>
        <InfoTooltip text={help} />
      </span>
    </Table.Th>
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

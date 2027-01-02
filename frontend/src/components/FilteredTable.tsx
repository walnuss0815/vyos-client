import { Stack, Text, type TableTrProps } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { onEnter } from '../lib/onEnter'
import type { Queued } from '../lib/queuedRows'
import DataTable, { type Column } from './DataTable'
import TextField from './TextField'

/** Thousands of rows make the page unusable. */
const MAX_ROWS = 200

interface FilteredTableProps<T> {
  rows: Queued<T>[]
  rowKey: (row: T) => string
  columns: Column<T>[]
  /** The values that the filter looks at, and their names. */
  filterBy: (row: T) => string[]
  filterPlaceholder: string
  /** Like those of DataTable. */
  badges?: (row: Queued<T>) => ReactNode
  actions?: (row: Queued<T>) => ReactNode
  rowProps?: (row: Queued<T>) => TableTrProps
  /** Shown while rows are filtered, such as what moving a row means then. */
  filterNote?: ReactNode
  empty: string
  /** The add button, shown below `empty`. */
  emptyAction?: ReactNode
}

/** A table for what can have thousands of rows, with a filter if it is long. */
export default function FilteredTable<T>({ rows, filterBy, filterPlaceholder, filterNote, empty, emptyAction, ...props }: FilteredTableProps<T>) {
  const [filter, setFilter] = useState('')
  const text = filter.trim().toLowerCase()
  const shown = text ? rows.filter((row) => filterBy(row).some((value) => value.toLowerCase().includes(text))) : rows

  return (
    <Stack gap="xs">
      {(rows.length > 10 || filter) && (
        <TextField
          label="Filter"
          type="search"
          placeholder={filterPlaceholder}
          value={filter}
          onChange={setFilter}
          // In a form, Enter would submit that.
          onKeyDown={onEnter(() => {})}
          maw={400}
        />
      )}
      {shown.length > MAX_ROWS && (
        <Text size="xs" c="dimmed" role="status">
          Only the first {MAX_ROWS} of {shown.length.toLocaleString('en')} are shown. Use the filter to find the others.
        </Text>
      )}
      {text && filterNote && (
        <Text size="xs" c="dimmed">
          {filterNote}
        </Text>
      )}
      <DataTable
        rows={shown}
        limit={MAX_ROWS}
        empty={text ? 'Nothing matches the filter.' : empty}
        emptyAction={text ? undefined : emptyAction}
        {...props}
      />
    </Stack>
  )
}

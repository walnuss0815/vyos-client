import { Button } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import type { Queued } from '../lib/queuedRows'
import DataTable, { type Column } from './DataTable'
import DeleteAction from './DeleteAction'
import RowAction from './RowAction'
import Section from './Section'

interface EntryListProps<T> {
  title: string
  help?: string
  /** What one row is, such as "IPv4 pool". */
  noun: string
  /** Such as "summaries", if it isn't the noun with an "s". */
  plural?: string
  /** What the rows belong to, such as "L2TP". */
  area?: string
  rows: Queued<T>[]
  path: (name: string) => string[]
  columns: Column<T>[]
  badges?: (row: Queued<T>) => ReactNode
  /** More buttons for a row, before "Edit". */
  actions?: (row: Queued<T>) => ReactNode
  /** What stops working without the row. */
  warning?: (row: T) => string | undefined
  /** Whether `warning` still waits for data. */
  loading?: boolean
  /** See DeleteAction. */
  emptyParent?: (row: Queued<T>) => string[] | undefined
  /** The EntryDrawer to add or edit a row. */
  form: (entry: T | undefined, onClose: () => void) => ReactNode
}

/** A section with a table whose rows are added and edited in a drawer. */
export default function EntryList<T extends { name: string }>({
  title,
  help,
  noun,
  plural = `${noun}s`,
  area,
  rows,
  path,
  columns,
  badges,
  actions,
  warning,
  loading,
  emptyParent,
  form,
}: EntryListProps<T>) {
  const [open, setOpen] = useState<{ entry?: T }>()

  return (
    <Section title={title} help={help} action={<Button onClick={() => setOpen({})}>Add {noun}</Button>}>
      <DataTable
        rows={rows}
        rowKey={(row) => row.name}
        columns={columns}
        badges={badges}
        actions={(row) => {
          const target = [area, noun, row.name].filter(Boolean).join(' ')
          return (
            <>
              {actions?.(row)}
              {row.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setOpen({ entry: row })} />
              )}
              <DeleteAction
                row={row}
                path={path(row.name)}
                emptyParent={emptyParent?.(row)}
                target={target}
                warning={warning?.(row)}
                disabled={loading}
              />
            </>
          )
        }}
        empty={`No ${plural} yet.`}
      />
      {open && form(open.entry, () => setOpen(undefined))}
    </Section>
  )
}

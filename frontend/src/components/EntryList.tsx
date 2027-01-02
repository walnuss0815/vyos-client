import { Badge, Button } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import type { Queued } from '../lib/queuedRows'
import { AreaAction } from './AreaLayout'
import DataTable, { type Column } from './DataTable'
import DeleteAction from './DeleteAction'
import DisableAction from './DisableAction'
import RowAction from './RowAction'
import Section from './Section'

interface EntryListProps<T> {
  /** Left out if it is all there is on the page: then there is no section, and
   * the add button is in the header of the area. */
  title?: string
  /** Of the section. A page without one has AreaHelp. */
  help?: string
  /** Whether it is the only list of the page, next to something else such as
   * settings. Puts the add button into the header of the area. */
  main?: boolean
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
  /** For rows that can be disabled: adds the badge and the button for it. */
  isDisabled?: (row: T) => boolean
  /** What stops working while the row is disabled. Asks first. */
  disableWarning?: (row: T) => string | undefined
  /** The same before a row is enabled. */
  enableWarning?: (row: T) => string | undefined
  /** The option that disables a row, if it isn't `disable`. */
  disableOption?: string
  /** Whether `warning` or `disableWarning` still waits for data. */
  loading?: boolean
  /** See DeleteAction. */
  emptyParent?: (row: Queued<T>) => string[] | undefined
  /** Instead of "No IPv4 pools yet.", if the list matters. */
  empty?: string
  /** The EntryDrawer to add or edit a row. */
  form: (entry: T | undefined, onClose: () => void) => ReactNode
}

/** A section with a table whose rows are added and edited in a drawer. */
export default function EntryList<T extends { name: string }>({
  title,
  help,
  main = !title,
  noun,
  plural = `${noun}s`,
  area,
  rows,
  path,
  columns,
  badges,
  actions,
  warning,
  isDisabled,
  disableWarning,
  enableWarning,
  disableOption,
  loading,
  emptyParent,
  empty = `No ${plural} yet.`,
  form,
}: EntryListProps<T>) {
  const [open, setOpen] = useState<{ entry?: T }>()

  const addButton = <Button onClick={() => setOpen({})}>Add {noun}</Button>
  const list = (
    <>
      {main && <AreaAction>{addButton}</AreaAction>}
      <DataTable
        rows={rows}
        rowKey={(row) => row.name}
        columns={columns}
        badges={(row) => (
          <>
            {isDisabled?.(row) && <Badge color="gray">Disabled</Badge>}
            {badges?.(row)}
          </>
        )}
        actions={(row) => {
          const target = [area, noun, row.name].filter(Boolean).join(' ')
          return (
            <>
              {actions?.(row)}
              {row.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setOpen({ entry: row })} />
              )}
              {isDisabled && (
                <DisableAction
                  row={{ disabled: isDisabled(row), queued: row.queued }}
                  path={path(row.name)}
                  option={disableOption}
                  target={target}
                  warning={disableWarning?.(row)}
                  enableWarning={enableWarning?.(row)}
                  locked={loading}
                />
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
        empty={empty}
        emptyAction={addButton}
      />
      {open && form(open.entry, () => setOpen(undefined))}
    </>
  )
  if (!title) return list
  return (
    <Section title={title} help={help} action={!main && addButton}>
      {list}
    </Section>
  )
}

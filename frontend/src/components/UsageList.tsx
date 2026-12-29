import { Anchor, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { QueuedStatus } from '../lib/queuedRows'
import { compareNames, compareNumbers } from '../lib/sortable'
import DataTable, { type Column } from './DataTable'
import { ServiceState } from './ServiceSwitch'

export interface UsageRow {
  /** Groups the rows. Either all of them have one or none. */
  area?: string
  name: string
  /** The address of its page. */
  to: string
  state: { enabled: boolean; disabled?: boolean; queued?: QueuedStatus }
  /** Such as "2 networks". */
  entries?: string
  /** What it is for, if the name doesn't say it. */
  about?: string
}

type Row = UsageRow & { index: number; queued?: QueuedStatus }

/** For sorting: on, paused, off. */
const rank = ({ state: { enabled, disabled } }: Row) => (enabled ? Number(disabled ?? false) : 2)

interface UsageListProps {
  /** What one row is, such as "Service". */
  kind: string
  /** In the order of the table. */
  rows: UsageRow[]
  /** What `enabled` means, if it isn't "On" and "Off". */
  words?: { on: string; off: string }
}

/** Links to pages, and whether the router uses what is on them. */
export default function UsageList({ kind, rows, words }: UsageListProps) {
  const columns: Column<Row>[] = [
    {
      label: kind,
      render: ({ name, to, about }) => (
        <div>
          <Anchor component={Link} to={to} inherit>
            {name}
          </Anchor>
          {about && (
            <Text size="xs" c="dimmed">
              {about}
            </Text>
          )}
        </div>
      ),
      compare: (a, b) => compareNames(a.name, b.name),
    },
    {
      label: 'State',
      render: ({ state: { enabled, disabled } }) => <ServiceState enabled={enabled} paused={disabled} words={words} />,
      compare: (a, b) => compareNumbers(rank(a), rank(b)) || compareNumbers(a.index, b.index),
    },
    { label: 'Entries', render: ({ entries }) => entries },
  ]
  const hasAreas = rows.some((row) => row.area)
  if (hasAreas) {
    columns.unshift({
      label: 'Area',
      render: ({ area }) => area,
      compare: (a, b) => compareNumbers(a.index, b.index),
      fixed: true,
    })
  }

  return (
    <DataTable
      rows={rows.map((row, index) => ({ ...row, index, queued: row.state.queued }))}
      rowKey={(row) => row.name}
      columns={columns}
      sortedBy={hasAreas ? 'Area' : undefined}
      empty=""
    />
  )
}

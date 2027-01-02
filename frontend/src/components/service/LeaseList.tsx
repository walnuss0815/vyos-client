import { Badge, Group, Paper, Stack, Text } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { groupLeasesByPool } from '../../lib/dhcpLeases'
import DataTable, { type Column } from '../DataTable'
import Section from '../Section'
import TextField from '../TextField'

/** In all tables together, because there can be thousands of leases. */
const MAX_ROWS = 200
const MIN_ROWS_PER_TABLE = 10

interface LeaseListProps<L> {
  leases: L[]
  rowKey: (lease: L) => string
  columns: Column<L>[]
  badges?: (lease: L) => ReactNode
  actions?: (lease: L) => ReactNode
  /** The values that the filter looks at, and their names. */
  filterBy: (lease: L) => string[]
  filterPlaceholder: string
  /** Shown if there are no leases at all. */
  empty: string
  /** Shown instead of the list while the server isn't running, such as "The DHCP server is not running." */
  notRunning?: string
}

/** The leases of a DHCP server with a filter and a table for each network. */
export default function LeaseList<L extends { pool: string }>({
  leases,
  filterBy,
  filterPlaceholder,
  empty,
  notRunning,
  ...tableProps
}: LeaseListProps<L>) {
  const [filter, setFilter] = useState('')
  const text = filter.trim().toLowerCase()
  const shown = text ? leases.filter((lease) => filterBy(lease).some((value) => value.toLowerCase().includes(text))) : leases
  const groups = groupLeasesByPool(shown)
  const limit =
    shown.length > MAX_ROWS ? Math.max(MIN_ROWS_PER_TABLE, Math.floor(MAX_ROWS / groups.length)) : undefined

  const table = (rows: L[]) => (
    <DataTable rows={rows} limit={limit} empty={text ? 'No lease matches the filter.' : empty} {...tableProps} />
  )

  if (notRunning) {
    return (
      <Paper withBorder px="md" py="xs">
        <Group gap="xs">
          <Badge color="gray">Not running</Badge>
          <Text size="sm" c="dimmed">
            {notRunning}
          </Text>
        </Group>
      </Paper>
    )
  }

  return (
    <Stack gap="md">
      {leases.length > 0 && (
        <TextField
          label="Filter"
          type="search"
          placeholder={filterPlaceholder}
          value={filter}
          onChange={setFilter}
          maw={400}
        />
      )}
      {groups.length === 0 && table([])}
      {groups.map(({ pool, leases }) => (
        <Section key={pool} title={`${pool} (${leases.length.toLocaleString('en')})`}>
          {limit !== undefined && leases.length > limit && (
            <Text size="xs" c="dimmed" mb="xs" role="status">
              Only the first {limit} are shown. Use the filter to find the others.
            </Text>
          )}
          {table(leases)}
        </Section>
      ))}
    </Stack>
  )
}

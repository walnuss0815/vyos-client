import { Badge } from '@mantine/core'
import type { UseQueryResult } from '@tanstack/react-query'
import { compareNames } from '../../lib/sortable'
import type { HAProxyStatusRow } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import StatusPanel from '../StatusPanel'

const STATES: Record<string, { label: string; color: string }> = {
  UP: { label: 'Up', color: 'green' },
  OPEN: { label: 'Open', color: 'green' },
  DOWN: { label: 'Down', color: 'red' },
  'no check': { label: 'Not checked', color: 'gray' },
}

export function HaproxyStateBadge({ status }: { status: string }) {
  const { label, color } = STATES[status] ?? {
    label: status.charAt(0).toUpperCase() + status.slice(1).toLowerCase(),
    color: 'gray',
  }
  return <Badge color={color}>{label}</Badge>
}

const serverColumns: Column<HAProxyStatusRow>[] = [
  { label: 'Server', render: (row) => row.role, compare: (a, b) => compareNames(a.role, b.role), mono: true },
  { label: 'State', render: ({ status }) => <HaproxyStateBadge status={status} /> },
  { label: 'Response time', render: (row) => row.respTime },
  { label: 'Last change', render: (row) => row.lastChange && `${row.lastChange} ago` },
]

/** The servers of a backend and whether they answer. */
export function BackendServers({ name, query }: { name: string; query: UseQueryResult<HAProxyStatusRow[]> }) {
  return (
    <StatusPanel query={query} title="Servers" error="Failed to load the HAProxy status.">
      {(rows) => (
        <DataTable
          rows={rows.filter((row) => row.proxyName === name && row.role !== 'FRONTEND' && row.role !== 'BACKEND')}
          rowKey={(row) => row.role}
          columns={serverColumns}
          empty="No servers found."
        />
      )}
    </StatusPanel>
  )
}

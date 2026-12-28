import { Text } from '@mantine/core'
import { useDynamicDnsStatus } from '../../hooks/useServiceStatus'
import { describeDynamicDns, type DynamicDnsStatus } from '../../lib/dynamicDnsStatus'
import type { DynamicDnsEntry } from '../../lib/serviceDnsDynamicForm'
import DataTable, { type Column } from '../DataTable'
import NeighborBadge from '../routing/NeighborBadge'
import StatusPanel from '../StatusPanel'

const columns: Column<DynamicDnsStatus>[] = [
  { label: 'Host name', render: ({ hostName }) => hostName || 'not named', mono: true },
  {
    label: 'State',
    render: ({ states }) =>
      states.map(({ family, state }) => (
        <span key={family} className={states.length > 1 ? 'block' : undefined}>
          <NeighborBadge {...state} label={states.length > 1 ? `${family}: ${state.label}` : state.label} />
        </span>
      )),
  },
  { label: 'Address', render: ({ addresses }) => addresses.join(', '), mono: true },
  { label: 'Last update', render: ({ lastUpdate }) => lastUpdate },
]

/** The last result for each host name. `entries` are those on the router. */
export default function DynamicDnsStatusPanel({ entries }: { entries: DynamicDnsEntry[] }) {
  const query = useDynamicDnsStatus(entries.flatMap((entry) => entry.hostNames))
  if (entries.length === 0) return null

  return (
    <StatusPanel
      query={query}
      help="The last update is when the address last changed at the provider, by the clock of the router."
      error="Failed to load the dynamic DNS status."
    >
      {(results) => {
        const rows = describeDynamicDns(entries, results)
        return (
          <>
            <DataTable
              rows={rows}
              rowKey={(row) => String(rows.indexOf(row))}
              columns={columns}
              empty="No results yet."
            />
            {rows.some((row) => !row.hostName) && (
              <Text size="xs" c="dimmed" mt={4}>
                This version of VyOS doesn't say which host name a result belongs to.
              </Text>
            )}
          </>
        )
      }}
    </StatusPanel>
  )
}

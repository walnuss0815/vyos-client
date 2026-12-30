import { Group, Stack, Text } from '@mantine/core'
import { useLiveState } from '../../hooks/useLiveState'
import { useOnRequest } from '../../hooks/useOnRequest'
import { countOf } from '../../lib/countOf'
import { compareNames } from '../../lib/sortable'
import { getLdpLabelCount, getLdpNeighbors, type LdpNeighbor } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import LoadButton from '../LoadButton'
import NeighborBadge from '../routing/NeighborBadge'
import StatusPanel from '../StatusPanel'

const STATES: Record<LdpNeighbor['state'], { label: string; color: string; details?: string }> = {
  connected: { label: 'Connected', color: 'green' },
  connecting: { label: 'Connecting', color: 'yellow' },
  heard: { label: 'Not connected', color: 'red', details: 'but it can be heard' },
  unknown: { label: 'Unknown', color: 'gray' },
}

const columns: Column<LdpNeighbor>[] = [
  {
    label: 'Router ID',
    render: ({ routerId }) => routerId,
    compare: (a, b) => compareNames(a.routerId, b.routerId),
    mono: true,
  },
  { label: 'State', render: ({ state }) => <NeighborBadge {...STATES[state]} /> },
  { label: 'Heard on', render: ({ sources }) => sources.join(', '), mono: true },
  { label: 'Session over', render: ({ family, state }) => state !== 'heard' && (family === 'ipv6' ? 'IPv6' : 'IPv4') },
  { label: 'Connected for', render: ({ uptime }) => uptime },
]

/** The routers that LDP exchanges labels with, and on request how many labels
 * are in use. */
export default function LdpStatus() {
  const query = useLiveState({ queryKey: ['ldp-neighbors'], queryFn: getLdpNeighbors, select: (res) => res.neighbors })
  const labels = useOnRequest(['ldp-labels'], getLdpLabelCount)

  return (
    <StatusPanel
      query={query}
      error="Failed to load the LDP neighbors."
      help="If a neighbor stays not connected, compare the passwords, and check whether both routers have a route to each other's transport address."
    >
      {(neighbors) => (
        <Stack gap="xs">
          <DataTable
            rows={neighbors}
            rowKey={({ routerId, family }) => `${routerId} ${family}`}
            columns={columns}
            empty="No LDP neighbors found."
          />
          <Group gap="xs">
            <LoadButton query={labels} label="Count the labels in use" error="Failed to count the labels." />
            {labels.data && (
              <Text size="sm">
                {labels.data.count > 0
                  ? `${countOf(labels.data.count, 'label')} from LDP in use`
                  : 'No labels from LDP are in use'}
              </Text>
            )}
          </Group>
        </Stack>
      )}
    </StatusPanel>
  )
}

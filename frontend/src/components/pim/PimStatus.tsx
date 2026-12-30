import { Alert, Badge, Stack } from '@mantine/core'
import type { UseQueryResult } from '@tanstack/react-query'
import { PIM, type PimVersion } from '../../lib/pimForm'
import { compareNames } from '../../lib/sortable'
import type { PimStatus as Status } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import MulticastGroups from '../routing/MulticastGroups'
import NeighborBadge from '../routing/NeighborBadge'
import StatusPanel from '../StatusPanel'

const neighborColumns: Column<Status['neighbors'][number]>[] = [
  {
    label: 'Neighbor',
    render: ({ address }) => address,
    compare: (a, b) => compareNames(a.address, b.address),
    mono: true,
  },
  { label: 'Interface', render: (neighbor) => neighbor.interface, mono: true },
  { label: 'There for', render: ({ uptime }) => uptime },
]

const pointColumns: Column<Status['rendezvousPoints'][number]>[] = [
  {
    label: 'Rendezvous point',
    render: ({ address }) => address,
    compare: (a, b) => compareNames(a.address, b.address),
    mono: true,
  },
  { label: 'Groups', render: ({ groups }) => groups, mono: true },
  {
    label: 'State',
    render: ({ self, interface: iface }) =>
      self ? (
        <NeighborBadge label="This router" color="green" />
      ) : iface ? (
        <NeighborBadge label="Has a route" color="green" details={`through ${iface}`} />
      ) : (
        <NeighborBadge label="No route" color="red" details="PIM has to run on the interface that leads to it" />
      ),
  },
]

/** The neighbors, rendezvous points and groups that PIM knows now. */
export default function PimStatus({ version, query }: { version: PimVersion; query: UseQueryResult<Status> }) {
  const { name } = PIM[version]
  return (
    <StatusPanel query={query} error={`Failed to load the status of ${name}.`}>
      {(status) =>
        status.running ? (
          <Stack gap="xs">
            <MulticastGroups
              groups={status.groups}
              label="Devices here want now:"
              none="No device here wants multicast now."
            />
            <DataTable
              rows={status.neighbors}
              rowKey={(neighbor) => `${neighbor.interface} ${neighbor.address}`}
              columns={neighborColumns}
              empty="No other routers with PIM were found."
            />
            {status.rendezvousPoints.length > 0 && (
              <DataTable
                rows={status.rendezvousPoints}
                rowKey={({ address, groups }) => `${address} ${groups}`}
                columns={pointColumns}
                badges={({ learned }) => learned && <Badge color="gray">Announced by a router</Badge>}
                empty=""
              />
            )}
          </Stack>
        ) : (
          <Alert color="red" py="xs">
            {name} has stopped. This can happen when a VRF is deleted. It starts again with the next change of its settings.
          </Alert>
        )
      }
    </StatusPanel>
  )
}

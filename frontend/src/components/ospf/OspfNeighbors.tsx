import { useOspfNeighbors } from '../../hooks/useOspfNeighbors'
import type { OspfVersion } from '../../lib/ospfForm'
import { compareNames } from '../../lib/sortable'
import type { OspfNeighbor } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import NeighborBadge from '../routing/NeighborBadge'
import StatusPanel from '../StatusPanel'

const CONNECTING = ['Down', 'Attempt', 'Init', '2-Way', 'ExStart', 'Exchange', 'Loading']

const columns: Column<OspfNeighbor>[] = [
  {
    label: 'Router ID',
    render: (neighbor) => neighbor.routerId || 'not known yet',
    compare: (a, b) => compareNames(a.routerId, b.routerId),
    mono: true,
  },
  { label: 'Interface', render: (neighbor) => neighbor.interface, mono: true },
  { label: 'State', render: (neighbor) => <State neighbor={neighbor} /> },
  { label: 'Role', render: (neighbor) => neighbor.role },
  { label: 'In this state for', render: (neighbor) => neighbor.stateFor },
]

function State({ neighbor: { state, role } }: { neighbor: OspfNeighbor }) {
  if (state === 'Full') return <NeighborBadge label="Full" color="green" />
  // Only the DR and the BDR of a link exchange routes with everyone.
  if (state === '2-Way' && role === 'DROther') {
    return <NeighborBadge label="2-Way" color="gray" details="normal between two DROther routers" />
  }
  return CONNECTING.includes(state) ? (
    <NeighborBadge label="Connecting" color="yellow" details={state} />
  ) : (
    <NeighborBadge label="Unknown" color="gray" details={state} />
  )
}

/** The live neighbors of one version of OSPF. */
export default function OspfNeighbors({ version, name }: { version: OspfVersion; name: string }) {
  const query = useOspfNeighbors(version)

  return (
    <StatusPanel query={query} error={`Failed to load the ${name} neighbors.`}>
      {(neighbors) => (
        <DataTable
          rows={neighbors}
          // A router can be a neighbor on several interfaces.
          rowKey={(neighbor) => String(neighbors.indexOf(neighbor))}
          columns={columns}
          empty={`No ${name} neighbors found.`}
        />
      )}
    </StatusPanel>
  )
}

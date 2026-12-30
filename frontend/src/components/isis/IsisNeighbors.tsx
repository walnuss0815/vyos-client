import { useLiveState } from '../../hooks/useLiveState'
import { ISIS_LEVEL_NAMES } from '../../lib/isisForm'
import { compareNames } from '../../lib/sortable'
import { getIsisNeighbors, type IsisNeighbor } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import NeighborBadge from '../routing/NeighborBadge'
import StatusPanel from '../StatusPanel'

const LEVELS: Record<number, string> = {
  1: ISIS_LEVEL_NAMES['level-1'],
  2: ISIS_LEVEL_NAMES['level-2'],
  3: ISIS_LEVEL_NAMES['level-1-2'],
}

const NAME: Column<IsisNeighbor> = {
  label: 'Neighbor',
  render: ({ name }) => name,
  compare: (a, b) => compareNames(a.name, b.name),
  mono: true,
}
const INTERFACE: Column<IsisNeighbor> = { label: 'Interface', render: (neighbor) => neighbor.interface, mono: true }
const STATE: Column<IsisNeighbor> = { label: 'State', render: ({ state }) => <State state={state} /> }

const COLUMNS: Record<'isis' | 'openfabric', Column<IsisNeighbor>[]> = {
  isis: [NAME, INTERFACE, { label: 'Level', render: ({ level }) => LEVELS[level] ?? level }, STATE],
  openfabric: [NAME, INTERFACE, { label: 'Domain', render: ({ domain }) => domain, mono: true }, STATE],
}

function State({ state }: { state: string }) {
  if (state === 'Up') return <NeighborBadge label="Up" color="green" />
  if (state === 'Initializing') {
    return <NeighborBadge label="Connecting" color="yellow" details="it doesn't hear this router yet" />
  }
  return state === 'Down' ? (
    <NeighborBadge label="Down" color="red" />
  ) : (
    <NeighborBadge label="Unknown" color="gray" details={state} />
  )
}

/** The live neighbors of IS-IS or OpenFabric. */
export default function IsisNeighbors({ protocol, name, vrf = '' }: { protocol: 'isis' | 'openfabric'; name: string; vrf?: string }) {
  const query = useLiveState({
    queryKey: ['isis-neighbors', protocol, vrf],
    queryFn: () => getIsisNeighbors(protocol, vrf),
    select: (res) => res.neighbors,
  })
  return (
    <StatusPanel
      query={query}
      error={`Failed to load the ${name} neighbors.`}
      help="Neighbors with their host name, or their ID until it is known. If one is missing, the password, the level or the network type is probably not the same on both sides."
    >
      {(neighbors) => (
        <DataTable
          rows={neighbors}
          // A router is there once for each interface and level.
          rowKey={(neighbor) => String(neighbors.indexOf(neighbor))}
          columns={COLUMNS[protocol]}
          empty={`No ${name} neighbors found.`}
        />
      )}
    </StatusPanel>
  )
}

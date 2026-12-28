import { describePrefixes } from '../../lib/bgpForm'
import { compareNames } from '../../lib/sortable'
import type { BgpNeighborState as State } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import Section from '../Section'
import BgpNeighborState from './BgpNeighborState'

const columns: Column<State>[] = [
  {
    label: 'Neighbor',
    render: (neighbor) => neighbor.name,
    compare: (a, b) => compareNames(a.name, b.name),
    mono: true,
  },
  { label: 'State', render: (neighbor) => <BgpNeighborState neighbor={neighbor} /> },
  { label: 'Remote AS', render: (neighbor) => neighbor.remoteAs },
  { label: 'Prefixes', render: describePrefixes },
]

/** The live neighbors that have no configuration of their own. */
export default function BgpOtherNeighbors({ neighbors }: { neighbors: State[] }) {
  return (
    <Section
      title="Other live neighbors"
      help="Neighbors on the router without an entry of their own, such as those that connected from a listen range."
    >
      <DataTable rows={neighbors} rowKey={(neighbor) => neighbor.name} columns={columns} empty="No other neighbors." />
    </Section>
  )
}

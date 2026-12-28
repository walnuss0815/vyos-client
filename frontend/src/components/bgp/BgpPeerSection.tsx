import { Badge, Button } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { BGP_FAMILIES, bgpPeerPath, describePrefixes, type BgpPeer, type BgpPeerKind } from '../../lib/bgpForm'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import type { BgpNeighborState as State } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import RowAction from '../RowAction'
import Section from '../Section'
import BgpNeighborState from './BgpNeighborState'
import BgpPeerForm from './BgpPeerForm'

const KINDS = {
  neighbor: { title: 'Neighbors', noun: 'neighbor', help: undefined },
  'peer-group': {
    title: 'Peer groups',
    noun: 'peer group',
    help: 'Settings for several neighbors. What is set for a neighbor itself comes first.',
  },
}

interface BgpPeerSectionProps {
  kind: BgpPeerKind
  neighbors: Queued<BgpPeer>[]
  peerGroups: Queued<BgpPeer>[]
  /** The live state of a neighbor, from useBgpNeighborStates. */
  stateOf?: (name: string) => State | undefined
}

/** The BGP neighbors or the peer groups, which have the same settings. */
export default function BgpPeerSection({ kind, neighbors, peerGroups, stateOf }: BgpPeerSectionProps) {
  const { title, noun, help } = KINDS[kind]
  const [form, setForm] = useState<{ peer?: BgpPeer }>()
  const groupOf = (peer: BgpPeer) => peerGroups.find((group) => group.name === peer.peerGroup)

  function describeRemoteAs(peer: BgpPeer) {
    const inherited = groupOf(peer)?.remoteAs
    return peer.remoteAs || (inherited ? `${inherited} (from the group)` : 'none')
  }

  function describeFamilies(peer: BgpPeer) {
    const active = BGP_FAMILIES.filter(({ key }) => peer[key].active || groupOf(peer)?.[key].active)
    return active.map(({ label }) => label).join(', ') || 'none'
  }

  function groupWarning(name: string) {
    const members = neighbors.filter((peer) => peer.peerGroup === name && peer.queued !== 'deleted')
    if (kind === 'neighbor' || members.length === 0) return
    return `${members.map((peer) => peer.name).join(', ')} ${members.length === 1 ? 'is' : 'are'} in this group. VyOS rejects the commit until no neighbor uses it.`
  }

  const liveColumn = (label: string, render: (state: State) => ReactNode): Column<BgpPeer> => ({
    label,
    render: (peer) => {
      const state = stateOf?.(peer.name)
      return state && render(state)
    },
  })

  const columns: Column<BgpPeer>[] = [
    {
      label: kind === 'neighbor' ? 'Neighbor' : 'Name',
      render: (peer) => peer.name,
      compare: (a, b) => compareNames(a.name, b.name),
      mono: true,
    },
    ...(stateOf ? [liveColumn('State', (state) => <BgpNeighborState neighbor={state} />)] : []),
    { label: 'Remote AS', render: describeRemoteAs },
    ...(kind === 'neighbor'
      ? [{ label: 'Peer group', render: (peer: BgpPeer) => peer.peerGroup, mono: true } satisfies Column<BgpPeer>]
      : []),
    { label: 'Routes', render: describeFamilies },
    ...(stateOf ? [liveColumn('Prefixes', describePrefixes)] : []),
    { label: 'Description', render: (peer) => peer.description },
  ]

  return (
    <Section title={title} help={help} action={<Button onClick={() => setForm({})}>Add {noun}</Button>}>
      <DataTable
        rows={kind === 'neighbor' ? neighbors : peerGroups}
        rowKey={(peer) => peer.name}
        columns={columns}
        badges={(peer) => (
          <>
            {peer.shutdown && <Badge color="gray">Shut down</Badge>}
            {peer.passive && <Badge color="gray">Passive</Badge>}
          </>
        )}
        actions={(peer) => {
          const target = `BGP ${noun} ${peer.name}`
          return (
            <>
              {peer.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ peer })} />
              )}
              <DeleteAction
                row={peer}
                path={bgpPeerPath(kind, peer.name)}
                target={target}
                warning={groupWarning(peer.name)}
              />
            </>
          )
        }}
        empty={`No ${noun}s yet.`}
      />
      {form && (
        <BgpPeerForm
          kind={kind}
          noun={noun}
          peer={form.peer}
          peers={kind === 'neighbor' ? neighbors : peerGroups}
          peerGroups={peerGroups}
          onClose={() => setForm(undefined)}
        />
      )}
    </Section>
  )
}

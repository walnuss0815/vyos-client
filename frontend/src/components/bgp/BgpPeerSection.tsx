import { Badge, Button, Text } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { useRoutesAdvice } from '../../hooks/useRoutesAdvice'
import {
  bgpPeerPath,
  filtersOf,
  inVrf,
  isInternalAs,
  isShutDown,
  shutdownEnds,
  PEER_FAMILIES,
  prefixLines,
  sessionEnds,
  unfilteredFamilies,
  type Bgp,
  type BgpPeer,
  type BgpPeerKind,
} from '../../lib/bgpForm'
import { keptEntries } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import type { BgpNeighborState as State } from '../../lib/vyosApi'
import { AreaAction } from '../AreaLayout'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import DisableAction from '../DisableAction'
import RowAction from '../RowAction'
import Section from '../Section'
import BgpNeighborState from './BgpNeighborState'
import BgpPeerForm from './BgpPeerForm'

const KINDS = {
  neighbor: {
    title: 'Neighbors',
    noun: 'neighbor',
    help: '"No filter" marks a neighbor in another AS without a route map or list for one direction. What happens then is in its form.',
  },
  'peer-group': {
    title: 'Peer groups',
    noun: 'peer group',
    help: 'Settings for several neighbors. What is set for a neighbor itself comes first.',
  },
}

interface BgpPeerSectionProps {
  root: string[]
  bgp: Bgp
  kind: BgpPeerKind
  neighbors: Queued<BgpPeer>[]
  peerGroups: Queued<BgpPeer>[]
  /** The groups with a listen range. */
  listenGroups?: string[]
  /** The live state of a neighbor, from useBgpNeighborStates. */
  stateOf?: (name: string) => State | undefined
}

/** The BGP neighbors or the peer groups, which have the same settings. */
export default function BgpPeerSection({
  root,
  bgp,
  kind,
  neighbors,
  peerGroups,
  listenGroups = [],
  stateOf,
}: BgpPeerSectionProps) {
  const { title, noun, help } = KINDS[kind]
  const advice = useRoutesAdvice(root)
  const [form, setForm] = useState<{ peer?: Queued<BgpPeer> }>()
  const groupOf = (peer: BgpPeer) => peerGroups.find((group) => group.name === peer.peerGroup)

  function describeRemoteAs(peer: BgpPeer) {
    const inherited = groupOf(peer)?.remoteAs
    return (
      <>
        {peer.remoteAs || (inherited ? `${inherited} (from the group)` : 'none')}
        {peer.peerGroup && (
          <Text span inherit c="dimmed" ff="monospace" fz="xs" className="block">
            Group {peer.peerGroup}
          </Text>
        )}
      </>
    )
  }

  /** The families, and below them what the neighbor has sent and got. */
  function describeFamilies(peer: BgpPeer) {
    const active = PEER_FAMILIES.filter(({ key }) => peer[key].active || groupOf(peer)?.[key].active)
    const state = stateOf?.(peer.name)
    return (
      <>
        {active.map(({ label }) => label).join(', ') || 'none'}
        {state &&
          prefixLines(state).map((line) => (
            <Text key={line} span inherit c="dimmed" className="block">
              {line}
            </Text>
          ))}
      </>
    )
  }

  function describeFilters(peer: BgpPeer) {
    const group = groupOf(peer)
    return PEER_FAMILIES.flatMap(({ key, label }) => {
      const filters = filtersOf(peer[key], group?.[key])
      return (['in', 'out'] as const)
        .filter((direction) => filters[direction].length > 0)
        .map((direction) => `${label} ${direction}: ${filters[direction].join(', ')}`)
    }).join('; ')
  }

  function isUnfiltered(peer: BgpPeer) {
    const group = groupOf(peer)
    return (
      kind === 'neighbor' &&
      isInternalAs(peer.remoteAs || group?.remoteAs || '', bgp.systemAs) === false &&
      unfilteredFamilies(peer, group, bgp.requiresPolicy).length > 0
    )
  }

  const membersOf = (group: string) => keptEntries(neighbors).filter((peer) => peer.peerGroup === group)

  function deleteWarning(peer: BgpPeer) {
    if (kind === 'neighbor') return isShutDown(peer, groupOf(peer)) ? undefined : sessionEnds(advice)
    const { name } = peer
    const users = membersOf(name).map((member) => member.name)
    if (listenGroups.includes(name)) users.push('a listen range')
    if (users.length === 0) return
    return `Used by ${users.join(', ')}. VyOS rejects the commit until nothing uses the group.`
  }

  /** Like the form of the peer: nothing ends that a group already shuts down. */
  function disableWarning(peer: BgpPeer) {
    if (isShutDown({ shutdown: false }, groupOf(peer))) return
    return shutdownEnds(kind, advice)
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
    {
      label: 'Routes',
      render: describeFamilies,
      help: stateOf ? 'Below the families: the prefixes that the neighbor sent and got.' : undefined,
    },
    { label: 'Filters', render: describeFilters, mono: true },
    { label: 'Description', render: (peer) => peer.description },
  ]

  const addButton = <Button onClick={() => setForm({})}>Add {noun}</Button>

  return (
    <Section title={title} help={help}>
      <AreaAction>{addButton}</AreaAction>
      <DataTable
        rows={kind === 'neighbor' ? neighbors : peerGroups}
        rowKey={(peer) => peer.name}
        columns={columns}
        badges={(peer) => (
          <>
            {peer.shutdown && <Badge color="gray">Shut down</Badge>}
            {peer.passive && <Badge color="gray">Passive</Badge>}
            {isUnfiltered(peer) && <Badge color="yellow">No filter</Badge>}
          </>
        )}
        actions={(peer) => {
          const target = `BGP ${noun} ${peer.name}${inVrf(root)}`
          return (
            <>
              {peer.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ peer })} />
              )}
              <DisableAction
                row={{ disabled: peer.shutdown, queued: peer.queued }}
                path={bgpPeerPath(root, kind, peer.name)}
                option="shutdown"
                target={target}
                warning={disableWarning(peer)}
              />
              <DeleteAction
                row={peer}
                path={bgpPeerPath(root, kind, peer.name)}
                target={target}
                warning={deleteWarning(peer)}
              />
            </>
          )
        }}
        empty={`No ${noun}s yet.`}
        emptyAction={addButton}
      />
      {form && (
        <BgpPeerForm
          root={root}
          bgp={bgp}
          kind={kind}
          noun={noun}
          peer={form.peer}
          peers={kind === 'neighbor' ? neighbors : peerGroups}
          peerGroups={peerGroups}
          members={kind === 'peer-group' && form.peer ? membersOf(form.peer.name) : undefined}
          hasListenRange={!!form.peer && listenGroups.includes(form.peer.name)}
          onClose={() => setForm(undefined)}
        />
      )}
    </Section>
  )
}

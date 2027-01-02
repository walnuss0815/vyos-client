import { Alert, Anchor, Badge, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import EntryList from '../../components/EntryList'
import LoadState from '../../components/LoadState'
import StatusPanel from '../../components/StatusPanel'
import DmvpnProfileForm from '../../components/vpn/DmvpnProfileForm'
import DmvpnTunnelForm from '../../components/vpn/DmvpnTunnelForm'
import TunnelStateBadge from '../../components/vpn/TunnelStateBadge'
import { useDmvpn, useDmvpnPeers } from '../../hooks/useDmvpn'
import {
  connectedHubs,
  dmvpnPath,
  dmvpnTunnelPath,
  noEncryption,
  profileOf,
  profilePath,
  tunnelInterfaceProblems,
  type DmvpnTunnel,
  type IpsecProfile,
} from '../../lib/dmvpnForm'
import { keptEntries } from '../../lib/formFields'
import { compareNames, compareStrings } from '../../lib/sortable'
import type { DmvpnPeer } from '../../lib/vyosApi'

/** What FRR calls the entries. */
const PEER_KINDS: Record<string, string> = {
  nhs: 'Hub',
  dynamic: 'Spoke, signed in',
  cached: 'Spoke, direct connection',
  static: 'Fixed address',
  incomplete: 'Looking for it',
  negative: 'Not found',
}

const peerColumns: Column<DmvpnPeer>[] = [
  { label: 'Address', render: ({ address }) => address, compare: (a, b) => compareNames(a.address, b.address), mono: true },
  { label: 'Tunnel', render: (peer) => peer.interface, mono: true },
  { label: 'Router', render: ({ kind }) => PEER_KINDS[kind] ?? kind },
  { label: 'Public address', render: ({ publicAddress }) => publicAddress, mono: true },
]

const profileColumns: Column<IpsecProfile>[] = [
  { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Tunnels', render: ({ tunnels }) => tunnels.join(', ') || 'none', mono: true },
  { label: 'IKE group', render: ({ ikeGroup }) => ikeGroup, mono: true },
  { label: 'ESP group', render: ({ espGroup }) => espGroup, mono: true },
  { label: 'Secret', render: ({ isSet }) => (isSet.secret ? 'set' : 'none') },
]

export default function DmvpnPage() {
  const { loaded, isError, tunnels, isEmpty, interfaces, profiles, ikeGroups, espGroups } = useDmvpn()
  const { query, stateOf } = useDmvpnPeers()
  const kept = keptEntries(tunnels)
  const activeProfiles = keptEntries(profiles)
  const interfaceOf = (name: string) => interfaces.find((iface) => iface.name === name)

  const problems = [
    ...kept.flatMap(({ name }) => tunnelInterfaceProblems(interfaceOf(name)).map((problem) => `${name}: ${problem}`)),
    ...(isEmpty
      ? ['DMVPN has to go together with its last tunnel. Undo the deletion of the tunnel, and delete it again.']
      : []),
  ]
  const otherTunnels = interfaces.filter(
    ({ name, addresses }) =>
      !kept.some((tunnel) => tunnel.name === name) && addresses.some((address) => !address.endsWith('/32')),
  )

  /** VyOS fails if nothing is left in DMVPN. */
  function deletePath(name: string) {
    const isLast = kept.length === 1 && kept[0].name === name && kept[0].queued !== 'new'
    return isLast ? dmvpnPath() : dmvpnTunnelPath(name)
  }

  const columns: Column<DmvpnTunnel>[] = [
    { label: 'Tunnel', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    { label: 'This router', render: ({ role }) => (role === 'hub' ? 'Hub' : 'Spoke') },
    { label: 'State', render: ({ name }) => <State state={stateOf(name)} /> },
    { label: 'Address', render: ({ name }) => interfaceOf(name)?.addresses.join(', '), mono: true },
    { label: 'Hubs', render: ({ hubs }) => hubs.flatMap((hub) => hub.publicAddresses).join(', '), mono: true },
    { label: 'Encrypted by', render: ({ name }) => profileOf(name, activeProfiles)?.name, mono: true },
  ]

  return (
    <>
      <Text size="sm" mb="md">
        DMVPN connects many sites with a single tunnel interface on each router. The spokes sign in to a hub, which
        helps them to find each other. First add a tunnel of the kind GRE without a remote address under{' '}
        <Anchor component={Link} to="/interfaces/tunnels" inherit>
          Interfaces › Tunnels
        </Anchor>
        , then choose it here and protect it with an IPsec profile. The networks behind the other routers need{' '}
        <Anchor component={Link} to="/protocols/static" inherit>
          routes
        </Anchor>{' '}
        or a routing protocol.
      </Text>

      <LoadState loaded={loaded} isError={isError} error="Failed to load the DMVPN configuration.">
        <CommitProblems problems={problems} />
        {kept.length > 0 && otherTunnels.length > 0 && (
          <Alert color="yellow" py="xs" mb="md">
            With DMVPN, VyOS only accepts IPv4 addresses with /32 on all tunnel interfaces, also those that have nothing
            to do with it. It rejects every change to {otherTunnels.map(({ name }) => name).join(', ')}, and may leave{' '}
            {otherTunnels.length > 1 ? 'them' : 'it'} out after a reboot. Change IPv4 addresses to /32 and add a route
            to the other side. Tunnels with IPv6 addresses don't go together with DMVPN.
          </Alert>
        )}
        <EntryList
          title="Tunnels"
          noun="tunnel"
          area="DMVPN"
          rows={tunnels}
          empty="No tunnels yet. First add a GRE tunnel without a remote address under Interfaces > Tunnels."
          path={deletePath}
          columns={columns}
          badges={(tunnel) =>
            tunnel.queued !== 'deleted' &&
            !profileOf(tunnel.name, activeProfiles) && <Badge color="yellow">Not encrypted</Badge>
          }
          warning={() =>
            'The connections to all routers through it are cut. If you reach this app through it, you lose access.'
          }
          form={(tunnel, onClose) => (
            <DmvpnTunnelForm tunnel={tunnel} tunnels={tunnels} interfaces={interfaces} onClose={onClose} />
          )}
        />
        {query.isEnabled && (
          <StatusPanel
            title="Known routers"
            help="A router that is gone stays here until its hold time is over, by default for up to 2 hours. With IPsec, it can disappear earlier."
            query={query}
            error="Failed to load the known routers."
          >
            {({ peers }) => (
              <DataTable
                rows={peers}
                rowKey={(peer) => `${peer.interface} ${peer.kind} ${peer.address}`}
                columns={peerColumns}
                empty="No other router is connected."
              />
            )}
          </StatusPanel>
        )}
        <EntryList
          title="IPsec profiles"
          help="They encrypt DMVPN tunnels. All routers of a network need the same secret and matching groups."
          noun="IPsec profile"
          area="DMVPN"
          rows={profiles}
          path={(name) => profilePath(name)}
          columns={profileColumns}
          isDisabled={(profile) => profile.disabled}
          disableWarning={({ tunnels }) => (tunnels.length > 0 ? noEncryption(tunnels) : undefined)}
          warning={({ tunnels, disabled }) =>
            tunnels.length > 0 && !disabled ? noEncryption(tunnels) : undefined
          }
          form={(profile, onClose) => (
            <DmvpnProfileForm
              profile={profile}
              profiles={profiles}
              tunnels={kept.map(({ name }) => name)}
              ikeGroups={ikeGroups}
              espGroups={espGroups}
              onClose={onClose}
            />
          )}
        />
      </LoadState>
    </>
  )
}

function State({ state }: { state: ReturnType<ReturnType<typeof useDmvpnPeers>['stateOf']> }) {
  if (!state) return null
  const { tunnel, peers } = state
  if (tunnel.role === 'spoke') {
    const connected = connectedHubs(tunnel, peers).length
    return (
      <TunnelStateBadge
        state={connected === 0 ? 'down' : connected < tunnel.hubs.length ? 'partlyDown' : 'connected'}
      />
    )
  }
  const spokes = peers.filter(({ kind }) => kind === 'dynamic').length
  return (
    <Badge component="span" color={spokes > 0 ? 'green' : 'gray'} miw="max-content">
      {spokes === 1 ? '1 spoke' : `${spokes || 'No'} spokes`}
    </Badge>
  )
}

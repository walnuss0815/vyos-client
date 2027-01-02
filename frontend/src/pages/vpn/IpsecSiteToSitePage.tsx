import { Anchor, Badge, Button } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import {
  PeerAuthenticationFields,
  PeerConnectionFields,
  PeerGeneralFields,
  PeerTunnelsField,
  PeerVtiFields,
} from '../../components/vpn/PeerFields'
import TunnelStateBadge from '../../components/vpn/TunnelStateBadge'
import EntryDrawer from '../../components/EntryDrawer'
import { useIpsecPeers } from '../../hooks/useIpsecPeers'
import { useIpsecTunnels } from '../../hooks/useIpsecTunnels'
import { compareStrings } from '../../lib/sortable'
import { blankPeer, PEER_WARNING, peerPath, peerToOps, type Peer } from '../../lib/vpnPeerForm'
import { describeNetworks } from '../../lib/vpnTunnelState'

const nameColumn: Column<Peer> = {
  label: 'Name',
  render: ({ name }) => (
    <Anchor component={Link} to={`/vpn/ipsec-site-to-site/${encodeURIComponent(name)}`} inherit miw="12ch">
      {name}
    </Anchor>
  ),
  compare: (a, b) => compareStrings(a.name, b.name),
  mono: true,
}

const configColumns: Column<Peer>[] = [
  { label: 'Remote address', render: (peer) => peer.remoteAddresses.join(', ') || 'any', mono: true },
  {
    label: 'Local address',
    render: (peer) => peer.localAddress || (peer.dhcpInterface ? `from DHCP on ${peer.dhcpInterface}` : 'none'),
    mono: true,
  },
  { label: 'Authentication', render: (peer) => peer.authMode },
  { label: 'Tunnels', render: describeTunnels, mono: true },
  { label: 'Description', render: (peer) => peer.description },
]

function describeTunnels({ tunnels, vtiInterface }: Peer) {
  const networks = tunnels.map((tunnel) => `${describeNetworks(tunnel)}${tunnel.disabled ? ' (disabled)' : ''}`)
  return [...networks, vtiInterface].filter(Boolean).join('; ')
}

export default function IpsecSiteToSitePage() {
  const { peers, choices, loaded, isError } = useIpsecPeers()
  const tunnels = useIpsecTunnels()
  const [adding, setAdding] = useState(false)

  const addButton = <Button onClick={() => setAdding(true)}>Add peer</Button>

  const stateColumn: Column<Peer> = {
    label: 'State',
    render: ({ name }) => {
      const state = tunnels.stateOf(name)
      return state && <TunnelStateBadge state={state} />
    },
  }

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
        {tunnels.query.isError && <LoadError>Failed to load the state of the tunnels.</LoadError>}
        <DataTable
          rows={peers}
          rowKey={(peer) => peer.name}
          columns={[nameColumn, stateColumn, ...configColumns]}
          badges={(peer) => peer.disabled && <Badge color="gray">Disabled</Badge>}
          actions={(peer) => {
            const target = `IPsec peer ${peer.name}`
            return (
              <>
                <DisableAction row={peer} path={peerPath(peer.name)} target={target} warning={PEER_WARNING} />
                <DeleteAction row={peer} path={peerPath(peer.name)} target={target} warning={PEER_WARNING} />
              </>
            )
          }}
          empty="No site-to-site peers yet."
          emptyAction={addButton}
        />
      </LoadState>

      {adding && (
        <EntryDrawer
          noun="peer"
          area="IPsec"
          namePlaceholder="branch-office"
          checkName={(name) => (/^[-_a-zA-Z0-9|@]+$/.test(name) ? undefined : 'Use only letters, digits, - and _.')}
          blank={blankPeer()}
          rows={peers}
          toOps={peerToOps}
          onClose={() => setAdding(false)}
        >
          {(form) => (
            <>
              <PeerGeneralFields {...form} />
              <PeerConnectionFields {...form} {...choices} />
              <PeerAuthenticationFields {...form} />
              <PeerTunnelsField {...form} {...choices} />
              <PeerVtiFields {...form} {...choices} />
            </>
          )}
        </EntryDrawer>
      )}
    </>
  )
}

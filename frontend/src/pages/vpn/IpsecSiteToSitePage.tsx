import { Anchor, Badge, Button, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadState from '../../components/LoadState'
import {
  PeerAuthenticationFields,
  PeerConnectionFields,
  PeerGeneralFields,
  PeerTunnelsField,
  PeerVtiFields,
} from '../../components/vpn/PeerFields'
import VpnEntryDrawer from '../../components/vpn/VpnEntryDrawer'
import { useIpsecPeers } from '../../hooks/useIpsecPeers'
import { compareStrings } from '../../lib/sortable'
import { blankPeer, PEER_WARNING, peerPath, peerToOps, type Peer } from '../../lib/vpnPeerForm'

const columns: Column<Peer>[] = [
  {
    label: 'Name',
    render: ({ name }) => (
      <Anchor component={Link} to={`/vpn/ipsec-site-to-site/${encodeURIComponent(name)}`} inherit>
        {name}
      </Anchor>
    ),
    compare: (a, b) => compareStrings(a.name, b.name),
    mono: true,
  },
  { label: 'Remote address', render: (peer) => peer.remoteAddresses.join(', ') || 'any', mono: true },
  {
    label: 'Local address',
    render: (peer) => peer.localAddress || (peer.isSet.dhcpInterface ? 'from DHCP' : 'none'),
    mono: true,
  },
  { label: 'Authentication', render: (peer) => peer.authMode },
  { label: 'Tunnels', render: describeTunnels, mono: true },
  { label: 'Description', render: (peer) => peer.description },
]

function describeTunnels({ tunnels, vtiInterface }: Peer) {
  const networks = tunnels.map(({ localPrefixes, remotePrefixes, disabled }) => {
    const ends = `${localPrefixes.join(', ') || 'router'} ↔ ${remotePrefixes.join(', ') || 'peer'}`
    return disabled ? `${ends} (disabled)` : ends
  })
  return [...networks, vtiInterface].filter(Boolean).join('; ')
}

export default function IpsecSiteToSitePage() {
  const { peers, choices, loaded, isError } = useIpsecPeers()
  const [adding, setAdding] = useState(false)

  const addButton = <Button onClick={() => setAdding(true)}>Add peer</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
        <DataTable
          rows={peers}
          rowKey={(peer) => peer.name}
          columns={columns}
          badges={(peer) => peer.disabled && <Badge color="gray">Disabled</Badge>}
          actions={(peer) => (
            <DeleteAction
              row={peer}
              path={peerPath(peer.name)}
              target={`IPsec peer ${peer.name}`}
              warning={PEER_WARNING}
            />
          )}
          empty="No site-to-site peers yet."
          emptyAction={addButton}
        />
      </LoadState>

      {adding && (
        <VpnEntryDrawer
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
              <Text size="xs" c="dimmed">
                You find all other settings on the page of the peer, also before you commit it.
              </Text>
            </>
          )}
        </VpnEntryDrawer>
      )}
    </>
  )
}

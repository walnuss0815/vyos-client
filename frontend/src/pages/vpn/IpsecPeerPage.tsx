import { Badge, Stack } from '@mantine/core'
import { useParams } from 'react-router-dom'
import EntryPage from '../../components/EntryPage'
import LoadState from '../../components/LoadState'
import SettingsForm from '../../components/SettingsForm'
import {
  PeerAuthenticationFields,
  PeerConnectionFields,
  PeerGeneralFields,
  PeerOptionFields,
  PeerTunnelsField,
  PeerVtiFields,
} from '../../components/vpn/PeerFields'
import { useIpsecPeers } from '../../hooks/useIpsecPeers'
import { blankPeer, parsePeers, PEER_WARNING, peerPath, peerToOps, type Peer } from '../../lib/vpnPeerForm'

export default function IpsecPeerPage() {
  const { name = '' } = useParams()
  const { peers, choices, node, loaded, isError } = useIpsecPeers()
  const { committed } = node(
    (vpn) => parsePeers(vpn).find((peer) => peer.name === name) ?? { ...blankPeer(), name },
    peerPath(name),
  )
  const row = peers.find((peer) => peer.name === name)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
      <EntryPage
        back={{ to: '/vpn/ipsec-site-to-site', label: 'Site-to-site peers' }}
        kind="IPsec peer"
        name={name}
        row={row}
        path={peerPath(name)}
        warning={PEER_WARNING}
        badges={row?.disabled && <Badge color="gray">Disabled</Badge>}
      >
        {(peer) => (
          <SettingsForm<Peer>
            target={`IPsec peer ${name}`}
            long
            saved={peer}
            committed={committed}
            toOps={peerToOps}
          >
            {(form) => (
              <Stack gap="sm">
                <PeerGeneralFields {...form} />
                <PeerConnectionFields {...form} {...choices} />
                <PeerAuthenticationFields {...form} />
                <PeerTunnelsField {...form} {...choices} />
                <PeerVtiFields {...form} {...choices} />
                <PeerOptionFields {...form} {...choices} />
              </Stack>
            )}
          </SettingsForm>
        )}
      </EntryPage>
    </LoadState>
  )
}

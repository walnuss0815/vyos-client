import { Badge, Stack } from '@mantine/core'
import { useParams } from 'react-router-dom'
import EntryPage from '../../components/EntryPage'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import {
  PeerAuthenticationFields,
  PeerConnectionFields,
  PeerGeneralFields,
  PeerOptionFields,
  PeerTunnelsField,
  PeerVtiFields,
} from '../../components/vpn/PeerFields'
import PeerTunnelStatus from '../../components/vpn/PeerTunnelStatus'
import TunnelStateBadge from '../../components/vpn/TunnelStateBadge'
import { useIpsecPeers } from '../../hooks/useIpsecPeers'
import { useIpsecTunnels } from '../../hooks/useIpsecTunnels'
import { blankPeer, parsePeers, PEER_WARNING, peerPath, peerToOps, type Peer } from '../../lib/vpnPeerForm'

export default function IpsecPeerPage() {
  const { name = '' } = useParams()
  const { peers, choices, node, loaded, isError } = useIpsecPeers()
  const { committed } = node(
    (vpn) => parsePeers(vpn).find((peer) => peer.name === name) ?? { ...blankPeer(), name },
    peerPath(name),
  )
  const row = peers.find((peer) => peer.name === name)
  const { query, stateOf, tunnelsOf } = useIpsecTunnels()
  const state = stateOf(name)
  const tunnels = tunnelsOf(name)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
      <EntryPage
        back={{ to: '/vpn/ipsec-site-to-site', label: 'Site-to-site peers' }}
        kind="IPsec peer"
        name={name}
        row={row}
        path={peerPath(name)}
        warning={PEER_WARNING}
        badges={
          <>
            {state && <TunnelStateBadge state={state} />}
            {row?.disabled && <Badge color="gray">Disabled</Badge>}
          </>
        }
      >
        {(peer) => (
          <>
            {tunnels.length > 0 && <PeerTunnelStatus query={query} tunnels={tunnels} />}
            <Section title="Settings">
              <SettingsForm<Peer>
                target={`IPsec peer ${name}`}
                long
                saved={peer}
                committed={committed}
                toOps={peerToOps}
              >
                {(form) => (
                  <Stack gap="sm">
                    <PeerGeneralFields {...form} isActive={peer.queued !== 'new' && !peer.disabled} />
                    <PeerConnectionFields {...form} {...choices} />
                    <PeerAuthenticationFields {...form} />
                    <PeerTunnelsField {...form} {...choices} />
                    <PeerVtiFields {...form} {...choices} />
                    <PeerOptionFields {...form} {...choices} />
                  </Stack>
                )}
              </SettingsForm>
            </Section>
          </>
        )}
      </EntryPage>
    </LoadState>
  )
}

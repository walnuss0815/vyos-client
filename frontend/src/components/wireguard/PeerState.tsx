import { Badge } from '@mantine/core'
import type { LivePeer } from '../../hooks/useWireguardStates'
import { formatDuration } from '../../lib/formatDuration'
import type { WireguardPeerState } from '../../lib/wireguardState'
import type { Column } from '../DataTable'

const STATES: Record<WireguardPeerState, { label: string; color: string }> = {
  connected: { label: 'Connected', color: 'green' },
  idle: { label: 'Not connected', color: 'gray' },
  never: { label: 'Never connected', color: 'gray' },
  down: { label: 'Down', color: 'red' },
}

/** The columns with the live state of a peer. */
export const peerStateColumns = <T,>(liveOf: (row: T) => LivePeer | undefined): Column<T>[] => [
  {
    label: 'State',
    render: (row) => {
      const peer = liveOf(row)
      return (
        peer && (
          <Badge component="span" color={STATES[peer.state].color} miw="max-content">
            {STATES[peer.state].label}
          </Badge>
        )
      )
    },
  },
  {
    label: 'Last contact',
    render: (row) => {
      const seconds = liveOf(row)?.lastHandshakeSeconds
      return seconds !== undefined && `${formatDuration(seconds)} ago`
    },
  },
  {
    label: 'Traffic',
    render: (row) => {
      const peer = liveOf(row)
      return peer?.received && `${peer.received} received, ${peer.sent} sent`
    },
  },
]

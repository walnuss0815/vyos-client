import { Badge } from '@mantine/core'
import type { TunnelState } from '../../lib/vpnTunnelState'

const STATES: Record<TunnelState, { label: string; color: string }> = {
  connected: { label: 'Connected', color: 'green' },
  partlyDown: { label: 'Partly connected', color: 'yellow' },
  partlyWaiting: { label: 'Partly connected', color: 'gray' },
  down: { label: 'Down', color: 'red' },
  waiting: { label: 'Not connected', color: 'gray' },
  unknown: { label: 'Unknown', color: 'gray' },
}

/** The live state of an IPsec peer or tunnel, from useIpsecTunnels. */
export default function TunnelStateBadge({ state }: { state: TunnelState }) {
  const { label, color } = STATES[state]
  return (
    <Badge color={color} miw="max-content">
      {label}
    </Badge>
  )
}

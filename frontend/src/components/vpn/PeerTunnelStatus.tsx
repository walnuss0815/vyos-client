import type { useIpsecTunnels } from '../../hooks/useIpsecTunnels'
import { describeTraffic } from '../../lib/vpnFields'
import type { TunnelStatus } from '../../lib/vpnTunnelState'
import DataTable, { type Column } from '../DataTable'
import StatusPanel from '../StatusPanel'
import TunnelStateBadge from './TunnelStateBadge'

const columns: Column<TunnelStatus>[] = [
  { label: 'Tunnel', render: (tunnel) => tunnel.label, mono: true },
  { label: 'State', render: ({ state }) => state && <TunnelStateBadge state={state} /> },
  { label: 'Networks', render: (tunnel) => tunnel.networks, mono: true },
  { label: 'Up for', render: (tunnel) => tunnel.upFor },
  { label: 'Traffic', render: describeTraffic },
]

interface PeerTunnelStatusProps {
  query: ReturnType<typeof useIpsecTunnels>['query']
  tunnels: TunnelStatus[]
}

/** The live state of each tunnel of a site-to-site peer. */
export default function PeerTunnelStatus({ query, tunnels }: PeerTunnelStatusProps) {
  return (
    <StatusPanel
      query={query}
      help="The time and the traffic count from the last key change. Both start again with each new key, by default about once an hour."
      error="Failed to load the state of the tunnels."
    >
      {() => <DataTable rows={tunnels} rowKey={(tunnel) => tunnel.label} columns={columns} empty="No active tunnels." />}
    </StatusPanel>
  )
}

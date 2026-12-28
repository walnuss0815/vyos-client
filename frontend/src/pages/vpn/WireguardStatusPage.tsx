import { Badge, Button, Paper } from '@mantine/core'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import LoadState from '../../components/LoadState'
import StatusPanel from '../../components/StatusPanel'
import { peerStateColumns } from '../../components/wireguard/PeerState'
import { useWireguardStates } from '../../hooks/useWireguardStates'
import { compareNames } from '../../lib/sortable'
import type { InterfacePeer } from '../../lib/wireguardForm'

/** The state of the WireGuard tunnels. Their settings are with the interfaces. */
export default function WireguardStatusPage() {
  const { config, query, peers, peerOf } = useWireguardStates()

  const columns: Column<InterfacePeer>[] = [
    { label: 'Peer', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    { label: 'Interface', render: ({ iface }) => iface, compare: (a, b) => compareNames(a.iface, b.iface), mono: true },
    ...peerStateColumns<InterfacePeer>((peer) => peerOf(peer.iface, peer.name)),
    { label: 'Description', render: ({ description }) => description },
  ]

  return (
    <>
      <AreaAction>
        <Button component={Link} to="/interfaces/wireguard" variant="default">
          Interfaces and peers
        </Button>
      </AreaAction>

      <LoadState loaded={config.loaded} isError={config.isError} error="Failed to load interface configuration.">
        {query.isEnabled ? (
          <StatusPanel title="WireGuard tunnels" query={query} error="Failed to load the state of the peers.">
            {() => (
              <DataTable
                rows={peers}
                rowKey={({ iface, name }) => `${iface} ${name}`}
                columns={columns}
                badges={({ disabled }) => disabled && <Badge color="gray">Disabled</Badge>}
                empty="No peers yet."
              />
            )}
          </StatusPanel>
        ) : (
          <Paper withBorder p="lg" ta="center" c="dimmed" fz="sm">
            No WireGuard interfaces on this router. Add one under Interfaces.
          </Paper>
        )}
      </LoadState>
    </>
  )
}

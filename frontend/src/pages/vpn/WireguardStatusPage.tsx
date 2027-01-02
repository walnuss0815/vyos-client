import { Anchor, Badge, Button } from '@mantine/core'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import BusyButton from '../../components/BusyButton'
import DataTable, { type Column } from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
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
    {
      label: 'Interface',
      render: ({ iface }) => (
        <Anchor component={Link} to="/interfaces/wireguard" inherit>
          {iface}
        </Anchor>
      ),
      compare: (a, b) => compareNames(a.iface, b.iface), mono: true },
    ...peerStateColumns<InterfacePeer>((peer) => peerOf(peer.iface, peer.name)),
    { label: 'Description', render: ({ description }) => description },
  ]

  return (
    <>
      {query.isEnabled && (
        <AreaAction>
          <BusyButton variant="default" loading={query.isFetching} onClick={() => void query.refetch()}>
            Refresh
          </BusyButton>
        </AreaAction>
      )}

      <LoadState loaded={config.loaded} isError={config.isError} error="Failed to load interface configuration.">
        {query.isEnabled ? (
          <StatusPanel title="WireGuard tunnels" query={query} error="Failed to load the state of the peers." noRefresh>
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
          <EmptyState
            action={
              <Button component={Link} to="/interfaces/wireguard">
                Add WireGuard interface
              </Button>
            }
          >
            No WireGuard interfaces yet.
          </EmptyState>
        )}
      </LoadState>
    </>
  )
}

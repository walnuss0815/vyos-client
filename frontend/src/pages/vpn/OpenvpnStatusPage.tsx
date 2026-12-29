import { Badge, Button, Paper } from '@mantine/core'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import { DownUp } from '../../components/InterfacesTable'
import LoadState from '../../components/LoadState'
import { connectionColumns } from '../../components/openvpn/ConnectionColumns'
import StatusPanel from '../../components/StatusPanel'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useOpenvpnStates } from '../../hooks/useOpenvpnStates'
import { formatBytes } from '../../lib/formatBytes'
import { isUp } from '../../lib/interfaceState'
import { OPENVPN_MODES, type OpenvpnValues } from '../../lib/openvpnForm'
import { openvpnState } from '../../lib/openvpnState'
import { compareNames } from '../../lib/sortable'
import type { NetworkInterface, OpenvpnConnection } from '../../lib/vyosApi'

type Iface = OpenvpnValues & { name: string }
type Client = OpenvpnConnection & { server: string }

/** The state of the OpenVPN tunnels. Their settings are with the interfaces. */
export default function OpenvpnStatusPage() {
  const { config, query, interfaces } = useOpenvpnStates()
  const live = useInterfaces()

  const columns = (all: NetworkInterface[]): Column<Iface>[] => {
    const liveOf = ({ name, disabled }: Iface) => (disabled ? undefined : all.find((iface) => iface.name === name))
    return [
      { label: 'Interface', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
      { label: 'Mode', render: ({ mode }) => OPENVPN_MODES[mode]?.label ?? mode },
      {
        label: 'State',
        render(iface) {
          const found = liveOf(iface)
          if (!found) return
          const { label, color } = openvpnState(iface, isUp(found))
          return (
            <Badge component="span" color={color} miw="max-content">
              {label}
            </Badge>
          )
        },
      },
      {
        label: 'Traffic',
        render(iface) {
          const { rxBytes, txBytes } = liveOf(iface) ?? {}
          return (
            rxBytes !== undefined &&
            txBytes !== undefined && (
              <DownUp down={formatBytes(rxBytes)} up={formatBytes(txBytes)} labels={['Received', 'Sent']} />
            )
          )
        },
        mono: true,
      },
      { label: 'Description', render: ({ description }) => description },
    ]
  }
  const clientColumns: Column<Client>[] = [
    { label: 'Client', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    { label: 'Server', render: ({ server }) => server, compare: (a, b) => compareNames(a.server, b.server), mono: true },
    // Only those who are connected are listed.
    ...connectionColumns<Client>((client) => [client]).filter(({ label }) => label !== 'State'),
  ]

  return (
    <>
      <AreaAction>
        <Button component={Link} to="/interfaces/openvpn" variant="default">
          Interfaces and clients
        </Button>
      </AreaAction>

      <LoadState loaded={config.loaded} isError={config.isError} error="Failed to load interface configuration.">
        {interfaces.length === 0 ? (
          <Paper withBorder p="lg" ta="center" c="dimmed" fz="sm">
            No OpenVPN interfaces on this router. Add one under Interfaces.
          </Paper>
        ) : (
          <>
            <StatusPanel
              title="OpenVPN tunnels"
              help="VyOS doesn't know whether a site-to-site tunnel is connected, and neither does it for a client with a persistent interface. A client only notices that its server is gone after the keepalive time, by default 10 minutes."
              query={live}
              error="Failed to load the state of the interfaces."
            >
              {(all) => (
                <DataTable
                  rows={interfaces}
                  rowKey={({ name }) => name}
                  columns={columns(all)}
                  badges={({ disabled }) => disabled && <Badge color="gray">Disabled</Badge>}
                  empty="No OpenVPN interfaces."
                />
              )}
            </StatusPanel>
            {query.isEnabled && (
              <StatusPanel
                title="Connected clients"
                help="OpenVPN renews this list every 30 seconds."
                query={query}
                error="Failed to load the connected clients."
              >
                {({ servers }) => (
                  <DataTable
                    rows={servers.flatMap(({ name: server, clients }) => clients.map((client) => ({ ...client, server })))}
                    rowKey={({ server, name, remoteAddress }) => `${server} ${name} ${remoteAddress}`}
                    columns={clientColumns}
                    empty="Nobody is connected."
                  />
                )}
              </StatusPanel>
            )}
          </>
        )}
      </LoadState>
    </>
  )
}

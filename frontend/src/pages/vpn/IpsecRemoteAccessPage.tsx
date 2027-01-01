import { Alert, Badge, SimpleGrid } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import type { Column } from '../../components/DataTable'
import InterfaceField from '../../components/InterfaceField'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import ConnectedUsers from '../../components/vpn/ConnectedUsers'
import ConnectionForm from '../../components/vpn/ConnectionForm'
import ProfileDownload from '../../components/vpn/ProfileDownload'
import RadiusServerList from '../../components/vpn/RadiusServerList'
import RemoteAccessPoolList from '../../components/vpn/RemoteAccessPoolList'
import EntryList from '../../components/EntryList'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { compareStrings } from '../../lib/sortable'
import { parseRadiusServers } from '../../lib/vpnAuthForm'
import {
  cryptoGroupPath,
  parseEspGroups,
  parseIkeGroups,
  parseSharedKeys,
  sharedKeyPath,
} from '../../lib/vpnCryptoForm'
import { fieldOf, keptEntries } from '../../lib/formFields'
import {
  connectionPath,
  parseConnections,
  parseRemoteAccessDhcp,
  parseRemoteAccessPools,
  parseRemoteAccessRadius,
  remoteAccessDhcpToOps,
  remoteAccessNode,
  remoteAccessPath,
  remoteAccessRadiusToOps,
  type Connection,
  type RemoteAccessDhcp,
  type RemoteAccessRadius,
} from '../../lib/vpnRemoteAccessForm'

const columns: Column<Connection>[] = [
  { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  {
    label: 'Local address',
    render: (connection) => connection.localAddress || (connection.dhcpInterface ? `from DHCP on ${connection.dhcpInterface}` : 'none'),
    mono: true,
  },
  { label: 'Clients sign in with', render: (connection) => connection.clientMode || 'eap-mschapv2' },
  { label: 'Users', render: (connection) => connection.users.map((user) => user.name).join(', '), mono: true },
  { label: 'Pools', render: (connection) => connection.pools.join(', ') || 'none', mono: true },
  { label: 'Description', render: (connection) => connection.description },
]

const WARNING =
  "Its users are disconnected and can't connect again. If you reach this app through this VPN, you lose access."

export default function IpsecRemoteAccessPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('vpn')
  const [notice, setNotice] = useState<ReactNode>()
  const radiusPath = remoteAccessPath('radius', 'server')

  const connections = rows(parseConnections, ({ name }) => connectionPath(name))
  const active = node((vpn) => ({ connections: parseConnections(vpn) }), remoteAccessPath('connection'))
    .committed.connections.filter((connection) => !connection.disabled)
  const pools = rows(parseRemoteAccessPools, ({ name }) => remoteAccessPath('pool', name))
  const radiusServers = rows(
    (vpn) => parseRadiusServers(child(remoteAccessNode(vpn), 'radius')),
    ({ name }) => [...radiusPath, name],
  )
  const radius = node(parseRemoteAccessRadius, remoteAccessPath('radius'))
  const dhcp = node(parseRemoteAccessDhcp, remoteAccessPath('dhcp'))

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
      <ConnectedUsers
        server="ipsec"
        enabled={active.length > 0}
        hint={
          active.some((connection) => connection.clientMode === 'x509') &&
          'Clients that sign in with only a certificate (x509) are not listed.'
        }
      />
      {notice && (
        <Alert color="green" py="xs" mb="sm" role="status">
          {notice}
        </Alert>
      )}
      <EntryList
        title="Connections"
        help="Ways in for phones and computers with an IKEv2 client."
        noun="connection"
        area="IPsec"
        rows={connections}
        path={connectionPath}
        columns={columns}
        badges={(connection) => connection.disabled && <Badge color="gray">Disabled</Badge>}
        actions={(connection) => <ProfileDownload connection={connection} onNotice={setNotice} />}
        warning={() => WARNING}
        form={(connection, onClose) => (
          <ConnectionForm
            connection={connection}
            connections={connections}
            ikeGroups={keptEntries(rows(parseIkeGroups, ({ name }) => cryptoGroupPath('ike-group', name)))}
            espGroups={keptEntries(rows(parseEspGroups, ({ name }) => cryptoGroupPath('esp-group', name)))}
            pools={keptEntries(pools)}
            radiusServers={keptEntries(radiusServers)}
            ppks={keptEntries(rows((vpn) => parseSharedKeys(vpn, 'ppk'), ({ name }) => sharedKeyPath('ppk', name)))}
            hasDhcpServer={dhcp.server !== ''}
            onClose={onClose}
          />
        )}
      />
      <RemoteAccessPoolList pools={pools} connections={connections} />
      <Section
        title="Addresses from a DHCP server"
        help="For connections with dhcp as their address pool: this router asks the DHCP server for the address of each client."
      >
        <SettingsForm<RemoteAccessDhcp>
          target="IPsec DHCP"
          saved={dhcp}
          committed={dhcp.committed}
          toOps={remoteAccessDhcpToOps}
        >
          {(form) => {
            const field = fieldOf(form)
            const isNeeded = keptEntries(connections).some((connection) => connection.pools.includes('dhcp'))
            return (
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="DHCP server"
                  placeholder="none"
                  {...field('server')}
                  error={
                    (isNeeded && !form.values.server.trim() && 'A connection uses it.') ||
                    ipAddressError(form.values.server, 'IPv4')
                  }
                  hint="Its address, or the broadcast address of its network, like 192.168.1.255."
                />
                <InterfaceField
                  label="Interface to it"
                  placeholder="automatic"
                  {...field('interface')}
                  hint="Where this router reaches the DHCP server."
                />
              </SimpleGrid>
            )
          }}
        </SettingsForm>
      </Section>
      <RadiusServerList
        area="IPsec"
        path={radiusPath}
        servers={radiusServers}
        help="Used by connections whose clients sign in with eap-radius."
        canSkipAccounting
      />
      <Section title="RADIUS settings">
        <SettingsForm<RemoteAccessRadius>
          target="IPsec RADIUS"
          saved={radius}
          committed={radius.committed}
          toOps={remoteAccessRadiusToOps}
        >
          {(form) => {
            const { values } = form
            const field = fieldOf(form)
            return (
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Timeout (seconds)"
                  inputMode="numeric"
                  placeholder="2"
                  {...field('timeout')}
                  error={numberError(values.timeout, 1, 240)}
                />
                <TextField
                  label="NAS identifier"
                  placeholder="none"
                  {...field('nasIdentifier')}
                  hint="The name that this router gives itself."
                />
              </SimpleGrid>
            )
          }}
        </SettingsForm>
      </Section>
    </LoadState>
  )
}

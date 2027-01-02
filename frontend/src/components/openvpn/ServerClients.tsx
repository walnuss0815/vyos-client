import { Alert, Anchor, Badge, Button, Group, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ipAddressError } from '../../lib/fieldChecks'
import {
  blankOpenvpnClient,
  clientNameError,
  hasIpv6,
  networkPrefixError,
  openvpnClientOps,
  openvpnClientPath,
  type OpenvpnClient,
  type OpenvpnValues,
  type ServerClient,
} from '../../lib/openvpnForm'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import type { OpenvpnConnection } from '../../lib/vyosApi'
import CheckField from '../CheckField'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import EntryDrawer from '../EntryDrawer'
import ListField from '../ListField'
import RowAction from '../RowAction'
import Section from '../Section'
import TextField from '../TextField'
import ClientFile from './ClientFile'
import { connectionColumns } from './ConnectionColumns'

interface ServerClientsProps {
  iface: Queued<OpenvpnValues & { name: string }>
  /** The clients with settings of their own. */
  clients: Queued<ServerClient>[]
  /** Who is connected, if that is known. */
  connections?: OpenvpnConnection[]
  /** Shown if a client can be the user's own device. */
  warning?: string
}

type Row = Queued<OpenvpnClient> & { isConfigured: boolean }

/** Everyone who is connected to a server or has settings of their own there. */
export default function ServerClients({ iface, clients, connections, warning }: ServerClientsProps) {
  const server = iface.name
  const [savedFile, setSavedFile] = useState<string>()
  const [form, setForm] = useState<{ client?: Queued<OpenvpnClient>; name?: string }>()

  const others = [...new Set(connections?.map(({ name }) => name))].filter(
    (name) => !clients.some((client) => client.name === name),
  )
  const rows: Row[] = [
    ...clients.map((client) => ({ ...client, isConfigured: true })),
    ...others.map((name) => ({ ...blankOpenvpnClient, name, isConfigured: false })),
  ].sort((a, b) => compareNames(a.name, b.name))

  const target = (name: string) => `OpenVPN client ${name} of ${server}`
  const columns: Column<Row>[] = [
    { label: 'Client', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    ...connectionColumns<Row>(
      ({ name }) => connections?.filter((connection) => connection.name === name),
      ({ addresses }) => addresses.join(', '),
    ),
    { label: 'Networks behind it', render: ({ subnets }) => subnets.join(', '), mono: true },
  ]

  const addButton = <Button onClick={() => setForm({})}>Add client settings</Button>

  return (
    <Section
      title={`Clients of ${server}`}
      help="Everyone who is connected or has settings of their own here. A client with a certificate from the right CA can also connect without any settings. OpenVPN renews this list every 30 seconds."
      action={
        <Group gap="xs">
          <ClientFile server={iface} onSaved={setSavedFile} />
          {addButton}
        </Group>
      }
    >
      {savedFile && (
        <Alert color="green" py="xs" mb="sm" role="status">
          Downloaded {savedFile}. It contains the private key in plain text, so store it safely and don't send it
          unencrypted.
        </Alert>
      )}
      <DataTable
        rows={rows}
        rowKey={({ name }) => name}
        columns={columns}
        badges={({ disabled }) => disabled && <Badge color="gray">Disabled</Badge>}
        actions={(row) => (
          <>
            {row.queued !== 'deleted' && (
              <RowAction
                kind="edit"
                target={target(row.name)}
                onClick={() => setForm(row.isConfigured ? { client: row } : { name: row.name })}
              />
            )}
            {row.isConfigured && (
              <DeleteAction
                row={row}
                path={openvpnClientPath(server, row.name)}
                target={target(row.name)}
                warning={warning}
              />
            )}
          </>
        )}
        empty="No clients yet."
        emptyAction={addButton}
      />

      {form && (
        <EntryDrawer<OpenvpnClient>
          noun="OpenVPN client"
          area={server}
          entry={form.client}
          blank={{ ...blankOpenvpnClient, name: form.name ?? '' }}
          rows={clients}
          toOps={(before, after) => openvpnClientOps(server, before, after)}
          namePlaceholder="alice"
          nameHint="The common name (CN) in the certificate of the client, exactly as it is written there."
          checkName={clientNameError}
          onClose={() => setForm(undefined)}
        >
          {({ values, update }) => (
            <Stack gap="sm">
              {warning && (
                <Alert color="red" py="xs">
                  {warning}
                </Alert>
              )}
              <TextField
                label="Fixed address"
                placeholder="automatic"
                value={values.addresses.join(' ')}
                onChange={(address) => update('addresses', address.trim() ? [address.trim()] : [])}
                error={ipAddressError(values.addresses.join(' '))}
                hint="An IPv4 address from the network of the server that this client always gets. Best outside of the range for the others."
              />
              <ListField
                label="Networks behind the client"
                placeholder="192.168.50.0/24"
                value={values.subnets}
                onChange={(subnets) => update('subnets', subnets)}
                check={networkPrefixError}
                hint="Only if the client is a router, and you want to reach the devices in its network."
              />
              {values.subnets.length > 0 && (
                <Alert color="blue" py="xs">
                  <Text size="xs">
                    This tells OpenVPN which client the network belongs to. Packets need a way in both directions
                    besides:
                  </Text>
                  <Text size="xs" mt={4}>
                    1. This router needs a{' '}
                    <Anchor component={Link} to="/protocols/static" inherit>
                      static route
                    </Anchor>{' '}
                    to {values.subnets.join(' and ')} through the interface {server}.
                  </Text>
                  <Text size="xs" mt={4}>
                    2. The client needs a route back to your network: enter it below, or for all clients in the settings
                    of {server}. The devices behind the client have to use it as their gateway.
                  </Text>
                </Alert>
              )}
              <ListField
                label="Networks that this client also reaches"
                placeholder="192.168.1.0/24"
                value={values.pushRoutes}
                onChange={(pushRoutes) => update('pushRoutes', pushRoutes)}
                check={networkPrefixError}
                hint="Besides those that all clients of the server get. It is only a route: what a client may really reach is up to the firewall."
              />
              {hasIpv6(values) && (
                <Alert color="yellow" py="xs">
                  VyOS accepts IPv6 here, but the current versions don't set it up correctly for a single client.
                </Alert>
              )}
              <CheckField
                label="Disabled"
                value={values.disabled}
                onChange={(disabled) => update('disabled', disabled)}
                hint="Rejects the client, even with a valid certificate. If it is connected, it can stay so until it connects again."
              />
            </Stack>
          )}
        </EntryDrawer>
      )}
    </Section>
  )
}

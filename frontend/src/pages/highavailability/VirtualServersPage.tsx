import { Alert, Anchor, Badge, SimpleGrid, Stack } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { Column } from '../../components/DataTable'
import EntriesField from '../../components/EntriesField'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import EntryNameField from '../../components/EntryNameField'
import Fieldset from '../../components/Fieldset'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import { useIsSince } from '../../hooks/useIsSince'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import {
  BLANK_VIRTUAL_SERVER,
  newRealServer,
  parseVirtualServers,
  VIRTUAL_SERVER_ALGORITHMS,
  virtualServerPath,
  virtualServerToOps,
  type VirtualServer,
} from '../../lib/haVirtualServerForm'
import { parseVrrpSettings } from '../../lib/haVrrpForm'
import { compareStrings } from '../../lib/sortable'

const columns: Column<VirtualServer>[] = [
  { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  {
    label: 'Receives',
    render: ({ address, port, mark, protocol }) =>
      mark ? `mark ${mark}` : `${address.includes(':') ? `[${address}]` : address}:${port} ${protocol || 'tcp'}`,
    mono: true,
  },
  {
    label: 'Servers',
    render: ({ servers }) =>
      servers.map(({ address, port }) => (
        <span key={address} className="block">
          {address} port {port}
        </span>
      )),
    mono: true,
  },
  { label: 'Balancing', render: ({ algorithm }) => algorithm || 'least-connection' },
]

export default function VirtualServersPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('high-availability')
  const servers = rows(parseVirtualServers, ({ name }) => virtualServerPath(name))
  const { disabled } = node(parseVrrpSettings, ['high-availability'])

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the high availability configuration.">
      <Alert color="blue" py="xs" mb="md">
        Virtual servers spread connections over several servers inside the kernel.{' '}
        <Anchor component={Link} to="/load-balancing/haproxy" inherit>
          HAProxy
        </Anchor>{' '}
        is the easier choice for most: it can encrypt, choose by domain or path, and shows its state.
      </Alert>
      <EntryList
        title="Virtual servers"
        noun="virtual server"
        rows={servers}
        path={virtualServerPath}
        columns={columns}
        badges={() => disabled && <Badge color="gray">High availability is off</Badge>}
        form={(entry, onClose) => (
          <EntryDrawer
            noun="virtual server"
            entry={entry}
            blank={BLANK_VIRTUAL_SERVER}
            rows={servers}
            toOps={virtualServerToOps}
            namePlaceholder="web"
            onClose={onClose}
          >
            {(form) => <VirtualServerFields {...form} />}
          </EntryDrawer>
        )}
      />
    </LoadState>
  )
}

function VirtualServerFields({ values, update, submitted, hasField }: FormState<VirtualServer>) {
  const field = fieldOf({ values, update, hasField })
  const { address, port, mark, servers } = values
  const hasMark = mark.trim() !== ''
  const canSwitchOff = useIsSince(2026, 6)

  return (
    <>
      <Fieldset legend="Connections to">
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <TextField
              label="Address"
              required={!hasMark}
              placeholder="192.0.2.80"
              {...field('address')}
              error={(submitted && !hasMark && !address.trim() && 'Enter an address.') || ipAddressError(address)}
              hint="The router has to have it, for example as the virtual address of a VRRP group."
            />
            <TextField
              label="Port"
              required={!hasMark}
              inputMode="numeric"
              placeholder="80"
              {...field('port')}
              error={
                (submitted && !hasMark && !port.trim() && 'Enter a port.') ||
                (hasMark && port.trim() !== '' && "Can't be combined with a mark.") ||
                numberError(port, 0, 65535)
              }
            />
            <SelectField label="Protocol" options={['tcp', 'udp']} empty="Default (tcp)" {...field('protocol')} />
          </SimpleGrid>
          <OptionalFieldset legend="By mark instead" empty={!mark}>
            <TextField
              label="Mark"
              inputMode="numeric"
              placeholder="none"
              {...field('mark')}
              error={numberError(mark, 1, 2147483647)}
              hint="Takes the packets that a policy route has marked with this number, for example for several ports at once."
            />
          </OptionalFieldset>
        </Stack>
      </Fieldset>

      <EntriesField
        legend="Servers"
        entryName="server"
        entries={servers}
        onChange={(servers) => update('servers', servers)}
        blank={newRealServer}
        error={submitted && servers.length === 0 && 'Add at least one server.'}
      >
        {(server, change, isNew) => (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <EntryNameField
              label="Address"
              names={servers.map((other) => other.address)}
              value={server.address}
              onChange={(address) => change({ address })}
              isNew={isNew}
              submitted={submitted}
              placeholder="192.168.1.10"
              check={ipAddressError}
            />
            <TextField
              label="Port"
              required
              inputMode="numeric"
              placeholder="80"
              value={server.port}
              onChange={(port) => change({ port })}
              error={(submitted && !server.port.trim() && 'Enter a port.') || numberError(server.port, 0, 65535)}
            />
            <TextField
              label="Answers within (seconds)"
              inputMode="numeric"
              placeholder="5"
              value={server.connectionTimeout}
              onChange={(connectionTimeout) => change({ connectionTimeout })}
              error={
                (server.healthScript.trim() && server.connectionTimeout.trim() && "Isn't used with a script.") ||
                numberError(server.connectionTimeout, 1, 86400)
              }
              hint="The router opens a connection to each server regularly. Those that don't answer get no traffic."
            />
            <TextField
              label="Check with a script"
              placeholder="none"
              value={server.healthScript}
              onChange={(healthScript) => change({ healthScript })}
              hint="Such as /config/scripts/check-web.sh. It has to exist and be executable, and fail while the server doesn't work."
            />
          </SimpleGrid>
        )}
      </EntriesField>

      <Fieldset legend="Distribution">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SelectField
            label="Balancing"
            options={VIRTUAL_SERVER_ALGORITHMS}
            empty="Default (least-connection)"
            {...field('algorithm')}
            hint="VyOS gives all servers the same weight, so the weighted kinds are the same as those without."
          />
          <SelectField
            label="Forwarding"
            options={['nat', 'direct', 'tunnel']}
            empty="Default (nat)"
            {...field('forwardMethod')}
            hint="With nat, the answers have to come back through this router, so it has to be the gateway of the servers. With direct and tunnel, the servers answer themselves and need the virtual address too."
          />
          <TextField
            label="Same server for (seconds)"
            inputMode="numeric"
            placeholder="300"
            {...field('persistence')}
            error={numberError(values.persistence, canSwitchOff ? 0 : 1, 86400)}
            hint={`How long a client stays with its server after its last connection.${canSwitchOff ? ' With 0, each connection can go to another one.' : ''}`}
          />
          <TextField
            label="Check every (seconds)"
            inputMode="numeric"
            placeholder="10"
            {...field('checkInterval')}
            error={numberError(values.checkInterval, 1, 3600)}
          />
        </SimpleGrid>
      </Fieldset>
    </>
  )
}

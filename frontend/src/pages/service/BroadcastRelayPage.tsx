import { Badge, Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import CheckField from '../../components/CheckField'
import { AreaAction, AreaHelp } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import FormDrawer from '../../components/FormDrawer'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import ServiceSwitch from '../../components/ServiceSwitch'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { descriptionError, ipAddressError, newNameError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import {
  BLANK_BROADCAST_RELAY,
  broadcastRelayPath,
  broadcastRelayServicePath,
  broadcastRelayToOps,
  parseBroadcastRelays,
  type BroadcastRelay,
  type BroadcastRelayValues,
} from '../../lib/serviceBroadcastRelayForm'
import { compareNumbers } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<BroadcastRelay>[] = [
  { label: '#', render: (relay) => relay.name, compare: (a, b) => compareNumbers(+a.name, +b.name), mono: true },
  { label: 'Description', render: (relay) => relay.description },
  { label: 'UDP port', render: (relay) => relay.port, mono: true },
  { label: 'Interfaces', render: (relay) => relay.interfaces.join(', '), mono: true },
  { label: 'Source address', render: (relay) => relay.address || 'of the sender', mono: true },
]

export default function BroadcastRelayPage() {
  const { broadcastRelay, rows, loaded, isError } = useServiceConfig()
  const relays = rows(
    (service) => parseBroadcastRelays(child(service, 'broadcast-relay')),
    (relay) => broadcastRelayPath(relay.name),
  )
  const [form, setForm] = useState<{ relay?: BroadcastRelay }>()
  const addButton = <Button onClick={() => setForm({})}>Add relay</Button>

  /** VyOS fails to pause the service without relays, so it goes with the last. */
  function deletePath({ name, queued }: Queued<BroadcastRelay>) {
    const isLast = relays.every((other) => other.name === name || other.queued === 'deleted')
    return isLast && queued !== 'new' ? broadcastRelayServicePath() : broadcastRelayPath(name)
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <AreaHelp text="A relay forwards broadcasts, which normally stay in their own network, to other networks. Wake-on-LAN and the search for games or devices use them." />
      <ServiceSwitch
        name="Broadcast relay"
        path={broadcastRelayServicePath()}
        service={broadcastRelay}
        start={(onClose) => <RelayForm relays={relays} onClose={onClose} />}
      >
        <AreaAction>{addButton}</AreaAction>
        <DataTable
          rows={relays}
          rowKey={(relay) => relay.name}
          columns={columns}
          badges={(relay) => relay.disabled && <Badge color="gray">Disabled</Badge>}
          actions={(relay) => {
            const target = `broadcast relay ${relay.name}`
            return (
              <>
                {relay.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setForm({ relay })} />
                )}
                <DisableAction row={relay} path={broadcastRelayPath(relay.name)} target={target} />
                <DeleteAction row={relay} path={deletePath(relay)} target={target} />
              </>
            )
          }}
          empty="No relays yet."
          emptyAction={addButton}
        />
      </ServiceSwitch>
      {form && <RelayForm relay={form.relay} relays={relays} onClose={() => setForm(undefined)} />}
    </LoadState>
  )
}

interface RelayFormProps {
  /** undefined = adding a new relay. */
  relay?: BroadcastRelay
  relays: Queued<BroadcastRelay>[]
  onClose: () => void
}

function RelayForm({ relay, relays, onClose }: RelayFormProps) {
  const [nextNumber] = useState(() => String(Math.max(0, ...relays.map((other) => Number(other.name))) + 1))
  const [nameInput, setNameInput] = useState(relay?.name ?? nextNumber)
  const [values, setValues] = useState<BroadcastRelayValues>(relay ?? BLANK_BROADCAST_RELAY)
  const interfaceNames = useInterfaceNames()

  const name = nameInput.trim()
  const ops = broadcastRelayToOps(name, relay, values)

  function field<K extends keyof BroadcastRelayValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: BroadcastRelayValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: relay ? 'changed' : 'new',
      text: `broadcast relay ${name}${description && `: ${description}`}`,
    })
  }

  return (
    <FormDrawer
      title={relay ? `Edit broadcast relay ${name}` : 'Add broadcast relay'}
      dirty={ops.length > 0}
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Number"
              inputMode="numeric"
              locked={!!relay}
              value={nameInput}
              onChange={setNameInput}
              error={
                !relay && (name === '' ? 'Enter a number.' : (numberError(name, 1, 99) ?? newNameError(name, relays)))
              }
            />
            <TextField
              label="Description"
              data-autofocus
              {...field('description')}
              error={descriptionError(values.description)}
            />
          </SimpleGrid>
          <ListField
            label="Interfaces"
            required
            placeholder="eth1, eth2"
            suggestions={interfaceNames}
            {...field('interfaces')}
            error={submitted && values.interfaces.length < 2 && 'Enter at least two interfaces.'}
            hint="Broadcasts from one of them are sent to all others. Every interface needs an IPv4 address."
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="UDP port"
              required
              inputMode="numeric"
              placeholder="9"
              {...field('port')}
              error={numberError(values.port, 1, 65535) ?? (submitted && !values.port.trim() && 'Enter a port.')}
            />
            <TextField
              label="Source address"
              placeholder="of the sender"
              {...field('address')}
              error={ipAddressError(values.address, 'IPv4')}
              hint="An IPv4 address that the forwarded packets come from instead."
            />
          </SimpleGrid>
          <CheckField
            label="Disable this relay"
            {...field('disabled')}
            hint="Some versions of VyOS ignore this and go on forwarding. To be sure, delete the relay."
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

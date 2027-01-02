import { Button, Checkbox, Group, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import InfoTooltip from '../../components/InfoTooltip'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { useOwnContainer } from '../../hooks/useOwnContainer'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import {
  blankContainerNetworkFormValues,
  containerNetworkFormToOps,
  containerNetworkToFormValues,
  type ContainerNetworkFormValues,
} from '../../lib/containerNetworkForm'
import {
  containerNamePath,
  containerNetworkPath,
  parseContainerNetworks,
  parseContainers,
} from '../../lib/containerParse'
import { CONTAINER_MACVLAN_MODES, type ContainerNetwork } from '../../lib/containerTypes'
import {
  descriptionError,
  ipAddressError,
  ipv4Error,
  ipv6Error,
  newNameError,
  numberError,
} from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<ContainerNetwork>[] = [
  { label: 'Name', render: (network) => network.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Prefixes', render: (network) => network.prefixes.join(', '), mono: true },
  { label: 'Gateways', render: (network) => network.gateways.join(', ') || 'first address', mono: true },
  {
    label: 'Type',
    render: ({ type, macvlan }) => (type === 'macvlan' ? `macvlan on ${macvlan?.parent ?? '?'}` : 'bridge'),
  },
  { label: 'Description', render: (network) => network.description },
]

export default function NetworksPage() {
  const { rows, loaded, isError } = useQueuedConfig('container')
  const networks = rows(parseContainerNetworks, (network) => containerNetworkPath(network.name))
  const containers = rows(parseContainers, (container) => containerNamePath(container.name))
  const { loading } = useOwnContainer()
  const [form, setForm] = useState<{ network?: ContainerNetwork }>()

  const addButton = <Button onClick={() => setForm({})}>Add network</Button>
  /** The containers that will use the network after the commit. */
  const usersOf = (network: string) =>
    containers
      .filter(({ queued, networks }) => queued !== 'deleted' && networks.some(({ networkName }) => networkName === network))
      .map(({ name }) => name)

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load container configuration.">
        <DataTable
          rows={networks}
          rowKey={(network) => network.name}
          columns={columns}
          actions={(network) => {
            const target = `network ${network.name}`
            return (
              <>
                {network.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setForm({ network })} />
                )}
                <DeleteAction
                  row={network}
                  path={containerNetworkPath(network.name)}
                  target={target}
                  warning={
                    usersOf(network.name).length > 0
                      ? `Used by ${new Intl.ListFormat('en').format(usersOf(network.name))}. VyOS rejects the commit until they use another network.`
                      : undefined
                  }
                  disabled={loading}
                />
              </>
            )
          }}
          empty="No container networks yet."
          emptyAction={addButton}
        />
      </LoadState>

      {form && (
        <NetworkForm
          network={form.network}
          networks={networks}
          users={form.network ? usersOf(form.network.name) : []}
          onClose={() => setForm(undefined)}
        />
      )}
    </>
  )
}

const isIpv6 = (text: string) => text.includes(':')

function prefixError(text: string) {
  if (!text.includes('/')) return 'Enter a prefix like 172.20.0.0/24.'
  return isIpv6(text) ? ipv6Error(text) : ipv4Error(text)
}

/** VyOS accepts one prefix and one gateway for each IP version. */
function hasTwoOfAKind(values: string[]) {
  return values.filter(isIpv6).length > 1 || values.filter((value) => !isIpv6(value)).length > 1
}

interface NetworkFormProps {
  /** undefined = adding a new network. */
  network?: ContainerNetwork
  networks: Queued<ContainerNetwork>[]
  /** The containers that use the network. */
  users: string[]
  onClose: () => void
}

function NetworkForm({ network, networks, users, onClose }: NetworkFormProps) {
  const { networkVrfWarning } = useOwnContainer()
  const [nameInput, setNameInput] = useState(network?.name ?? '')
  const [values, setValues] = useState(
    network ? containerNetworkToFormValues(network) : blankContainerNetworkFormValues(),
  )

  const name = nameInput.trim()
  const ops = containerNetworkFormToOps(name, network, values)
  const { prefixes, gateways, type, macvlanMode, macvlanParent } = values

  function field<K extends keyof ContainerNetworkFormValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: ContainerNetworkFormValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  function nameError() {
    const error = newNameError(name, networks)
    if (error) return error
    if (name.length > 11) return 'Enter at most 11 characters.'
    if (!/^[-_a-zA-Z0-9]+$/.test(name)) return 'Use only letters, digits, - and _.'
  }

  function prefixesError(submitted: boolean) {
    if (hasTwoOfAKind(prefixes)) return 'Enter at most one IPv4 and one IPv6 prefix.'
    return submitted && prefixes.length === 0 && 'Enter a prefix.'
  }

  function gatewaysError() {
    if (hasTwoOfAKind(gateways)) return 'Enter at most one IPv4 and one IPv6 address.'
    const lonely = gateways.find((gateway) => !prefixes.some((prefix) => isIpv6(prefix) === isIpv6(gateway)))
    return lonely && prefixes.length > 0 && `${lonely} needs an ${isIpv6(lonely) ? 'IPv6' : 'IPv4'} prefix.`
  }

  function parentError(submitted: boolean) {
    const parent = macvlanParent.trim()
    if (!parent) return submitted && 'Enter an interface.'
    return !/^(bond|br|eth)\d+(\.\d+)?$/.test(parent) && 'Use an Ethernet, bond or bridge interface.'
  }

  return (
    <FormDrawer
      title={network ? `Edit network ${name}` : 'Add network'}
      dirty={ops.length > 0 || (!network && name !== '')}
      danger
      warning={network && values.vrf.trim() !== (network.vrf ?? '') ? networkVrfWarning(users) : undefined}
      onSubmit={() => queueChanges(ops, { kind: network ? 'changed' : 'new', text: `container network ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!network}
            data-autofocus={network ? undefined : true}
            locked={!!network}
            value={nameInput}
            onChange={setNameInput}
            error={!network && (submitted || name) && nameError()}
          />
          <TextField
            label="Description"
            data-autofocus={network ? true : undefined}
            {...field('description')}
            error={descriptionError(values.description)}
          />
          <ListField
            label="Prefixes"
            required
            placeholder="172.20.0.0/24"
            {...field('prefixes')}
            check={prefixError}
            error={prefixesError(submitted)}
            hint="The containers get their addresses from here. Use one that isn't in use anywhere else in your network."
          />
          <ListField
            label="Gateways"
            placeholder="first address of the prefix"
            {...field('gateways')}
            check={ipAddressError}
            error={gatewaysError()}
          />
          <SelectField
            label="Type"
            options={['bridge', 'macvlan']}
            empty="Default (bridge)"
            {...field('type')}
            hint="With bridge, the containers are in a network of their own behind the router. With macvlan, they appear as devices in the network of an interface."
          />
          {type === 'macvlan' && (
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <InterfaceField
                label="Interface"
                required
                placeholder="eth1"
                {...field('macvlanParent')}
                error={parentError(submitted)}
              />
              <SelectField
                label="Mode"
                required
                options={CONTAINER_MACVLAN_MODES}
                empty="Choose a mode"
                {...field('macvlanMode')}
                error={submitted && !macvlanMode && 'Choose a mode.'}
                hint="bridge lets the containers reach each other, private doesn't. vepa is for a switch that sends the traffic back."
              />
            </SimpleGrid>
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="MTU"
              inputMode="numeric"
              placeholder="1500"
              {...field('mtu')}
              error={numberError(values.mtu, 68, 16000)}
            />
            <VrfField {...field('vrf')} error={type === 'macvlan' && values.vrf.trim() && 'Not possible with macvlan.'} />
          </SimpleGrid>
          <Group gap={4}>
            <Checkbox
              label="Disable the DNS plugin"
              checked={values.noNameServer}
              onChange={(e) => field('noNameServer').onChange(e.target.checked)}
            />
            <InfoTooltip text="The containers then can't find each other by name, but can have DNS servers of their own." />
          </Group>
        </Stack>
      )}
    </FormDrawer>
  )
}

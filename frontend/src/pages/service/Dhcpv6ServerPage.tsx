import { Alert, Anchor, Badge, Button, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import { SubnetFields } from '../../components/service/Dhcpv6Fields'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { nextSubnetId } from '../../lib/dhcpSubnetIds'
import { descriptionError, dhcpNameError, ipAddressError, newNameError, numberError } from '../../lib/fieldChecks'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  BLANK_DHCPV6_NETWORK,
  BLANK_DHCPV6_SUBNET,
  blankDhcpv6Range,
  DHCPV6_LOG_LEVELS,
  dhcpv6NetworkPath,
  dhcpv6NetworkToOps,
  dhcpv6ServerPath,
  dhcpv6ServerToOps,
  dhcpv6SubnetToOps,
  parseDhcpv6Networks,
  type Dhcpv6Network,
  type Dhcpv6ServerConfig,
  type Dhcpv6ServerValues,
} from '../../lib/serviceDhcpv6ServerForm'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'DHCPv6 server'

const columns: Column<Dhcpv6Network>[] = [
  {
    label: 'Name',
    render: ({ name }) => (
      <Anchor component={Link} to={`/service/dhcpv6-server/${encodeURIComponent(name)}`} inherit>
        {name}
      </Anchor>
    ),
    compare: (a, b) => compareStrings(a.name, b.name),
    mono: true,
  },
  { label: 'Description', render: (network) => network.description },
  { label: 'Subnets', render: (network) => network.subnets.map(({ name }) => name).join(', '), mono: true },
  { label: 'Interface', render: (network) => network.interface || 'automatic', mono: true },
]

export default function Dhcpv6ServerPage() {
  const { dhcpv6Server, rows, loaded, isError } = useServiceConfig()
  const networks = rows(
    (service) => parseDhcpv6Networks(child(service, 'dhcpv6-server')),
    (network) => dhcpv6NetworkPath(network.name),
  )
  const [adding, setAdding] = useState(false)
  const isEmpty = networks.every((network) => network.queued === 'deleted')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch
        name={NAME}
        path={dhcpv6ServerPath()}
        service={dhcpv6Server}
        start={(onClose) => <AddNetwork networks={networks} onClose={onClose} />}
      >
        <Section title="Networks" action={<Button onClick={() => setAdding(true)}>Add network</Button>}>
          {isEmpty && !dhcpv6Server.disabled && (
            <Alert color="yellow" mb="xs" py="xs">
              VyOS doesn't accept the server without a network. Add one, or remove or pause the server.
            </Alert>
          )}
          <DataTable
            rows={networks}
            rowKey={(network) => network.name}
            columns={columns}
            badges={(network) => network.disabled && <Badge color="gray">Disabled</Badge>}
            actions={(network) => (
              <DeleteAction
                row={network}
                path={dhcpv6NetworkPath(network.name)}
                target={`DHCPv6 network ${network.name}`}
              />
            )}
            empty="No networks yet."
          />
        </Section>
        <Section title="Settings">
          <ServerSettings config={dhcpv6Server} />
        </Section>
      </ServiceSwitch>
      {adding && <AddNetwork networks={networks} onClose={() => setAdding(false)} />}
    </LoadState>
  )
}

function AddNetwork({ networks, onClose }: { networks: Queued<Dhcpv6Network>[]; onClose: () => void }) {
  const others = networks.flatMap((network) => network.subnets)
  const [nameInput, setNameInput] = useState('')
  const [network, setNetwork] = useState(BLANK_DHCPV6_NETWORK)
  const [subnetInput, setSubnetInput] = useState('')
  const [initialSubnet] = useState(() => ({
    ...BLANK_DHCPV6_SUBNET,
    subnetId: nextSubnetId(others),
    ranges: [blankDhcpv6Range([])],
  }))
  const [subnet, setSubnet] = useState(initialSubnet)

  const name = nameInput.trim()

  function queue() {
    const description = network.description.trim()
    queueChanges(
      [
        ...dhcpv6NetworkToOps(name, BLANK_DHCPV6_NETWORK, network),
        ...dhcpv6SubnetToOps(name, subnetInput.trim(), undefined, subnet),
      ],
      { kind: 'new', text: `DHCPv6 network ${name}${description && `: ${description}`}` },
    )
  }

  return (
    <FormDrawer
      title="Add DHCPv6 network"
      dirty={nameInput !== '' || subnetInput !== '' || network !== BLANK_DHCPV6_NETWORK || subnet !== initialSubnet}
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={2} spacing="xs">
            <TextField
              label="Name"
              required
              data-autofocus
              placeholder="LAN"
              value={nameInput}
              onChange={setNameInput}
              error={
                (submitted || name) &&
                (newNameError(name, networks) ?? dhcpNameError(name))
              }
            />
            <TextField
              label="Description"
              value={network.description}
              onChange={(description) => setNetwork({ ...network, description })}
              error={descriptionError(network.description)}
            />
          </SimpleGrid>
          <InterfaceField
            label="Interface of the network"
            placeholder="automatic"
            value={network.interface}
            onChange={(value) => setNetwork({ ...network, interface: value })}
          />
          <Fieldset legend="First subnet">
            <Stack gap="sm">
              <SubnetFields
                subnet={subnetInput}
                onSubnetChange={setSubnetInput}
                isNew
                values={subnet}
                onChange={(values) => setSubnet({ ...subnet, ...values })}
                submitted={submitted}
                others={others}
              />
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

function ServerSettings({ config }: { config: QueuedNode<Dhcpv6ServerConfig> }) {
  const interfaceNames = useInterfaceNames()

  return (
    <SettingsForm<Dhcpv6ServerValues>
      target={NAME}
      saved={config}
      committed={config.committed}
      toOps={dhcpv6ServerToOps}
    >
      {({ values, update }) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <ListField
              label="Listen interfaces"
              placeholder="automatic"
              suggestions={interfaceNames}
              value={values.listenInterfaces}
              onChange={(value) => update('listenInterfaces', value)}
              hint="Without any, the interfaces of the subnets are used."
            />
            <ListField
              label="Name servers"
              placeholder="none"
              value={values.nameServers}
              onChange={(value) => update('nameServers', value)}
              check={(value) => ipAddressError(value, 'IPv6')}
              hint="For all networks that have none of their own."
            />
            <TextField
              label="Preference"
              inputMode="numeric"
              placeholder="0"
              value={values.preference}
              onChange={(value) => update('preference', value)}
              error={numberError(values.preference, 0, 255)}
              hint="If there are several DHCPv6 servers, devices choose the one with the highest number."
            />
            <SelectField
              label="Log level"
              options={DHCPV6_LOG_LEVELS}
              empty="Default (info)"
              value={values.logLevel}
              onChange={(value) => update('logLevel', value)}
              hint="Older versions of VyOS don't have this option."
            />
          </SimpleGrid>
          <CheckField
            label="Don't add routes for delegated prefixes"
            value={values.disableRouteAutoinstall}
            onChange={(value) => update('disableRouteAutoinstall', value)}
            hint="Otherwise, the router adds a route to each router that it gives a prefix to."
          />
        </Stack>
      )}
    </SettingsForm>
  )
}

import { Alert, Anchor, Badge, Button, Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import FormDrawer from '../../components/FormDrawer'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import { SubnetFields } from '../../components/service/Dhcpv6Fields'
import PoolUsage from '../../components/service/PoolUsage'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useDhcpv6Leases } from '../../hooks/useDHCPLeases'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { isNotConfigured } from '../../hooks/useLiveState'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { computeDhcpv6Utilization } from '../../lib/dhcpPoolUtilization'
import { nextSubnetId } from '../../lib/dhcpSubnetIds'
import { descriptionError, dhcpNameError, ipAddressError, newNameError, numberError } from '../../lib/fieldChecks'
import { keptEntries } from '../../lib/formFields'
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
import { compareNumbers, compareStrings } from '../../lib/sortable'
import type { Dhcpv6Lease } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'DHCPv6 server'

/** Above, a percentage says nothing: it would always be 0. */
const MAX_COUNTED_ADDRESSES = 2 ** 16

/** `leases` is undefined if they are not known. */
const columnsFor = (leases: Dhcpv6Lease[] | undefined): Column<Dhcpv6Network>[] => [
  {
    label: 'Name',
    render: ({ name }) => (
      <Anchor component={Link} to={`/service/dhcpv6-server/networks/${encodeURIComponent(name)}`} inherit>
        {name}
      </Anchor>
    ),
    compare: (a, b) => compareStrings(a.name, b.name),
    mono: true,
  },
  { label: 'Description', render: (network) => network.description },
  { label: 'Subnets', render: (network) => network.subnets.map(({ name }) => name).join(', '), mono: true },
  { label: 'Interface', render: (network) => network.interface || 'automatic', mono: true },
  {
    label: 'Usage',
    render: (network) => <Usage network={network} leases={leases} />,
    compare: (a, b) =>
      compareNumbers(
        computeDhcpv6Utilization(a, leases ?? []).usagePercent,
        computeDhcpv6Utilization(b, leases ?? []).usagePercent,
      ),
  },
]

export default function Dhcpv6ServerPage() {
  const { dhcpv6Server, rows, loaded, isError } = useServiceConfig()
  const networks = rows(
    (service) => parseDhcpv6Networks(child(service, 'dhcpv6-server')),
    (network) => dhcpv6NetworkPath(network.name),
  )
  const { committed } = dhcpv6Server
  const leases = useDhcpv6Leases(committed.enabled && !committed.disabled)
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
        <CommitProblems
          problems={
            !isEmpty && !dhcpv6Server.disabled && keptEntries(networks).every((network) => network.disabled)
              ? ['All DHCPv6 networks are disabled. Enable one of them, or pause the server instead.']
              : []
          }
        />
        <Section title="Networks" action={<Button onClick={() => setAdding(true)}>Add network</Button>}>
          {isEmpty && !dhcpv6Server.disabled && (
            <Alert color="yellow" mb="xs" py="xs">
              VyOS doesn't accept the server without a network. Add one, or remove or pause the server.
            </Alert>
          )}
          {leases.isError && !isNotConfigured(leases.error) && (
            <LoadError>Failed to load the leases, so the usage is not known.</LoadError>
          )}
          <DataTable
            rows={networks}
            rowKey={(network) => network.name}
            columns={columnsFor(leases.data)}
            badges={(network) => network.disabled && <Badge color="gray">Disabled</Badge>}
            actions={(network) => (
              <>
                <DisableAction
                  row={network}
                  path={dhcpv6NetworkPath(network.name)}
                  target={`DHCPv6 network ${network.name}`}
                />
                <DeleteAction
                  row={network}
                  path={dhcpv6NetworkPath(network.name)}
                  target={`DHCPv6 network ${network.name}`}
                />
              </>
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

function Usage({ network, leases }: { network: Dhcpv6Network; leases: Dhcpv6Lease[] | undefined }) {
  const { prefixes, ...usage } = computeDhcpv6Utilization(network, leases ?? [])
  const isHuge = usage.size > MAX_COUNTED_ADDRESSES
  if (!leases) return usage.size === 0 ? 'no ranges' : isHuge ? 'not known' : `${usage.size} addresses`
  return (
    <Stack gap={2}>
      {usage.size === 0 ? (
        'no ranges'
      ) : isHuge ? (
        <Text size="xs" span>
          {usage.leased} leased
        </Text>
      ) : (
        <PoolUsage {...usage} />
      )}
      {prefixes > 0 && (
        <Text size="xs" span>
          {prefixes} {prefixes === 1 ? 'prefix' : 'prefixes'} delegated
        </Text>
      )}
    </Stack>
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

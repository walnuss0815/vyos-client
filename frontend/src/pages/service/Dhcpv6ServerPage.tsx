import { Alert, Anchor, Badge, Button, Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import FormDrawer from '../../components/FormDrawer'
import ListField from '../../components/ListField'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import { NetworkInterfaceField, SubnetFields } from '../../components/service/Dhcpv6Fields'
import Dhcpv6ServerProblems from '../../components/service/Dhcpv6ServerProblems'
import PoolUsage from '../../components/service/PoolUsage'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useDhcpv6Leases } from '../../hooks/useDHCPLeases'
import { useDhcpScope, useDhcpv6Server } from '../../hooks/useDhcpServer'
import { useInterfaceNamesIn } from '../../hooks/useInterfaceNamesIn'
import { isNotConfigured } from '../../hooks/useLiveState'
import { useOps } from '../../hooks/useOps'
import { child } from '../../lib/configTree'
import { computeDhcpv6Utilization } from '../../lib/dhcpPoolUtilization'
import { dhcpAccessWarning, servingSubnets } from '../../lib/dhcpAccess'
import { nextSubnetId } from '../../lib/dhcpSubnetIds'
import { interfacesOf } from '../../lib/dhcpv6Scope'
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
import { compareNumbers, compareStrings } from '../../lib/sortable'
import type { Dhcpv6Lease } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'

/** Above, a percentage says nothing: it would always be 0. */
const MAX_COUNTED_ADDRESSES = 2 ** 16

/** `leases` is undefined if they are not known. */
const columnsFor = (leases: Dhcpv6Lease[] | undefined, pageOf: (page: string) => string): Column<Dhcpv6Network>[] => [
  {
    label: 'Name',
    render: ({ name }) => (
      <Anchor component={Link} to={pageOf(`networks/${encodeURIComponent(name)}`)} inherit>
        {name}
      </Anchor>
    ),
    compare: (a, b) => compareStrings(a.name, b.name),
    mono: true,
  },
  { label: 'Description', render: (network) => network.description },
  { label: 'Subnets', render: (network) => network.subnets.map(({ name }) => name).join(', '), mono: true },
  { label: 'Interface', render: (network) => interfacesOf(network).join(', ') || 'none', mono: true },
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
  const { base, vrf, inScope, pageOf, dhcpv6Server, rows, node, loaded, isError } = useDhcpv6Server()
  const networks = rows(
    (service) => parseDhcpv6Networks(child(service, 'dhcpv6-server')),
    (network) => dhcpv6NetworkPath(base, network.name),
  )
  const { committed } = dhcpv6Server
  const access = useAccessAddresses()
  /** Asked before the whole server is paused or removed, or a network is deleted. */
  const warningOf = (subnets: string[]) => dhcpAccessWarning(access.client, subnets)
  // Only what gives addresses on the router now can take them away.
  const serving = servingSubnets(
    committed,
    node(
      (service) => ({ networks: parseDhcpv6Networks(child(service, 'dhcpv6-server')) }),
      dhcpv6ServerPath(base),
    ).committed.networks,
  )
  const serverWarning = warningOf(Object.values(serving).flat())
  const leases = useDhcpv6Leases(committed.enabled && !committed.disabled, vrf)
  const [adding, setAdding] = useState(false)
  const addButton = <Button onClick={() => setAdding(true)}>Add network</Button>
  const isEmpty = networks.every((network) => network.queued === 'deleted')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch
        name={inScope('DHCPv6 server')}
        path={dhcpv6ServerPath(base)}
        service={dhcpv6Server}
        warning={serverWarning}
        pauseWarning={serverWarning}
        locked={access.isLoading}
        start={(onClose) => <AddNetwork networks={networks} onClose={onClose} />}
      >
        <Dhcpv6ServerProblems />
        <Section
          title="Networks"
          help="Devices only ask a DHCPv6 server if router advertisements tell them to: turn on Get addresses with DHCPv6 there for the interface, also for one in a VRF."
        >
          <AreaAction>{addButton}</AreaAction>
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
            columns={columnsFor(leases.data, pageOf)}
            badges={(network) => network.disabled && <Badge color="gray">Disabled</Badge>}
            actions={(network) => (
              <>
                <DisableAction
                  row={network}
                  path={dhcpv6NetworkPath(base, network.name)}
                  target={inScope(`DHCPv6 network ${network.name}`)}
                  warning={warningOf(serving[network.name] ?? [])}
                  locked={access.isLoading}
                />
                <DeleteAction
                  row={network}
                  path={dhcpv6NetworkPath(base, network.name)}
                  target={inScope(`DHCPv6 network ${network.name}`)}
                  warning={warningOf(serving[network.name] ?? [])}
                  disabled={access.isLoading}
                />
              </>
            )}
            empty="No networks yet."
            emptyAction={addButton}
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
  const { base, inScope } = useDhcpScope('dhcpv6-server')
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

  const { ops, hasField } = useOps(
    () => [
      ...dhcpv6NetworkToOps(base, name, BLANK_DHCPV6_NETWORK, network),
      ...dhcpv6SubnetToOps(base, name, subnetInput.trim(), undefined, subnet),
    ],
    (clean) => {
      setNetwork(clean(network))
      setSubnet(clean(subnet))
    },
  )

  function queue() {
    const description = network.description.trim()
    queueChanges(ops, { kind: 'new', text: inScope(`DHCPv6 network ${name}${description && `: ${description}`}`) })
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
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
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
          <NetworkInterfaceField
            label="Interface of the network"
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
                hasField={hasField}
              />
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

function ServerSettings({ config }: { config: QueuedNode<Dhcpv6ServerConfig> }) {
  const { base, vrf, inScope } = useDhcpScope('dhcpv6-server')
  const { names } = useInterfaceNamesIn(vrf)

  return (
    <SettingsForm<Dhcpv6ServerValues>
      target={inScope('DHCPv6 server')}
      saved={config}
      committed={config.committed}
      toOps={(before, after) => dhcpv6ServerToOps(base, before, after)}
    >
      {({ values, update, hasField }) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <ListField
              label="Listen interfaces"
              placeholder="all"
              suggestions={names}
              value={values.listenInterfaces}
              onChange={(value) => update('listenInterfaces', value)}
              hint="Without any, the server answers on all interfaces, also on those of VRFs that have a server of their own."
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
              hidden={!hasField(values, 'logLevel')}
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

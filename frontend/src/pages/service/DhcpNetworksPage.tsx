import { Alert, Anchor, Badge, Button, Fieldset, Group, Stack } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import FormDrawer from '../../components/FormDrawer'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import { SubnetFields } from '../../components/service/DhcpFields'
import DhcpServerProblems from '../../components/service/DhcpServerProblems'
import DhcpServerSettings from '../../components/service/DhcpServerSettings'
import PoolUsage from '../../components/service/PoolUsage'
import ServiceSwitch from '../../components/ServiceSwitch'
import TextField from '../../components/TextField'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useDHCPLeases } from '../../hooks/useDHCPLeases'
import { useDhcpScope, useDhcpServer, useOtherDhcpSubnets } from '../../hooks/useDhcpServer'
import { child } from '../../lib/configTree'
import { computePoolUtilization } from '../../lib/dhcpPoolUtilization'
import { dhcpAccessWarning, servingSubnets } from '../../lib/dhcpAccess'
import { nextSubnetId } from '../../lib/dhcpSubnetIds'
import { dhcpNameError, newNameError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import {
  BLANK_DHCP_SUBNET,
  blankDhcpRange,
  dhcpNetworkPath,
  dhcpServerPath,
  dhcpSubnetToOps,
  parseDhcpNetworks,
  type DhcpNetwork,
} from '../../lib/serviceDhcpServerForm'
import { compareNumbers, compareStrings } from '../../lib/sortable'
import type { DHCPLease } from '../../lib/vyosApi'
import { queueChanges, toggleDeletion } from '../../store/pendingChanges'

/** `leases` is undefined if they are not known. */
const columnsFor = (leases: DHCPLease[] | undefined, pageOf: (page: string) => string): Column<DhcpNetwork>[] => [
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
  {
    label: 'Usage',
    render: (network) => <Usage network={network} leases={leases} />,
    compare: (a, b) =>
      compareNumbers(
        computePoolUtilization(a, leases ?? []).usagePercent,
        computePoolUtilization(b, leases ?? []).usagePercent,
      ),
  },
]

const parseNetworks = (service: unknown) => parseDhcpNetworks(child(service, 'dhcp-server'))

export default function DhcpNetworksPage() {
  const { base, vrf, inScope, pageOf, dhcpServer, rows, node, loaded, isError } = useDhcpServer()
  const name = inScope('DHCP server')
  const path = dhcpServerPath(base)
  const networks = rows(
    (service) => parseDhcpNetworks(child(service, 'dhcp-server')),
    (network) => dhcpNetworkPath(base, network.name),
  )
  const { committed } = dhcpServer
  const access = useAccessAddresses()
  /** Asked before the whole server is paused or removed, or a network is deleted. */
  const warningOf = (subnets: string[]) => dhcpAccessWarning(access.client, subnets)
  // Only what gives addresses on the router now can take them away.
  const serving = servingSubnets(committed, node((service) => ({ networks: parseNetworks(service) }), path).committed.networks)
  const serverWarning = warningOf(Object.values(serving).flat())
  const leases = useDHCPLeases(committed.enabled && !committed.disabled, vrf)
  const [adding, setAdding] = useState(false)
  const addButton = <Button onClick={() => setAdding(true)}>Add network</Button>
  const isEmpty = networks.every((network) => network.queued === 'deleted')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch
        name={name}
        path={path}
        service={dhcpServer}
        warning={serverWarning}
        pauseWarning={serverWarning}
        locked={access.isLoading}
        start={(onClose) => <AddNetwork networks={networks} onClose={onClose} />}
      >
        <DhcpServerProblems />
        <Section
          title="Networks"
          help="A network is what devices are plugged into, such as a LAN or a VLAN. It has one or more subnets."
        >
          <AreaAction>{addButton}</AreaAction>
          {isEmpty && !dhcpServer.disabled && (
            <Alert color="yellow" mb="xs" py="xs">
              <Group justify="space-between" gap="xs">
                <span>VyOS doesn't accept the server without a network. Add one, or remove or pause the server.</span>
                <Button
                  variant="default"
                  onClick={() => toggleDeletion(dhcpServer.queued, path, name)}
                >
                  Remove the server too
                </Button>
              </Group>
            </Alert>
          )}
          {leases.isError && <LoadError>Failed to load the leases, so the usage is not known.</LoadError>}
          <DataTable
            rows={networks}
            rowKey={(network) => network.name}
            columns={columnsFor(leases.data, pageOf)}
            badges={(network) => (
              <>
                {network.authoritative && <Badge color="gray">Authoritative</Badge>}
                {network.disabled && <Badge color="gray">Disabled</Badge>}
              </>
            )}
            actions={(network) => (
              <>
                <DisableAction
                  row={network}
                  path={dhcpNetworkPath(base, network.name)}
                  target={inScope(`DHCP network ${network.name}`)}
                  warning={warningOf(serving[network.name] ?? [])}
                  locked={access.isLoading}
                />
                <DeleteAction
                  row={network}
                  path={dhcpNetworkPath(base, network.name)}
                  target={inScope(`DHCP network ${network.name}`)}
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
          <DhcpServerSettings />
        </Section>
      </ServiceSwitch>
      {adding && <AddNetwork networks={networks} onClose={() => setAdding(false)} />}
    </LoadState>
  )
}

function Usage({ network, leases }: { network: DhcpNetwork; leases: DHCPLease[] | undefined }) {
  const usage = computePoolUtilization(network, leases ?? [])
  if (usage.size === 0) return 'no ranges'
  // VyOS doesn't show the leases of a disabled network.
  if (!leases || (network.disabled && usage.leased === 0)) return `${usage.size} addresses`
  return <PoolUsage {...usage} />
}

function AddNetwork({ networks, onClose }: { networks: Queued<DhcpNetwork>[]; onClose: () => void }) {
  const { base, inScope } = useDhcpScope()
  const others = networks.flatMap((network) => network.subnets)
  const elsewhere = useOtherDhcpSubnets()
  const [nameInput, setNameInput] = useState('')
  const [subnetInput, setSubnetInput] = useState('')
  const [initialSubnet] = useState(() => ({
    ...BLANK_DHCP_SUBNET,
    subnetId: nextSubnetId([...others, ...elsewhere]),
    ranges: [blankDhcpRange([])],
  }))
  const [subnet, setSubnet] = useState(initialSubnet)

  const name = nameInput.trim()

  return (
    <FormDrawer
      title="Add DHCP network"
      dirty={nameInput !== '' || subnetInput !== '' || subnet !== initialSubnet}
      onSubmit={() =>
        queueChanges(dhcpSubnetToOps(base, name, subnetInput.trim(), undefined, subnet), {
          kind: 'new',
          text: inScope(`DHCP network ${name}`),
        })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required
            data-autofocus
            placeholder="LAN"
            value={nameInput}
            onChange={setNameInput}
            error={(submitted || name) && (newNameError(name, networks) ?? dhcpNameError(name))}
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

import { Alert, Anchor, Badge, Button, Fieldset, Group, Stack } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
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
import { useDHCPLeases } from '../../hooks/useDHCPLeases'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { computePoolUtilization } from '../../lib/dhcpPoolUtilization'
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

const NAME = 'DHCP server'

/** `leases` is undefined if they are not known. */
const columnsFor = (leases: DHCPLease[] | undefined): Column<DhcpNetwork>[] => [
  {
    label: 'Name',
    render: ({ name }) => (
      <Anchor component={Link} to={`/service/dhcp-server/networks/${encodeURIComponent(name)}`} inherit>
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

export default function DhcpNetworksPage() {
  const { dhcpServer, rows, loaded, isError } = useServiceConfig()
  const networks = rows(
    (service) => parseDhcpNetworks(child(service, 'dhcp-server')),
    (network) => dhcpNetworkPath(network.name),
  )
  const { committed } = dhcpServer
  const leases = useDHCPLeases(committed.enabled && !committed.disabled)
  const [adding, setAdding] = useState(false)
  const isEmpty = networks.every((network) => network.queued === 'deleted')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch
        name={NAME}
        path={dhcpServerPath()}
        service={dhcpServer}
        start={(onClose) => <AddNetwork networks={networks} onClose={onClose} />}
      >
        <DhcpServerProblems />
        <Section
          title="Networks"
          help="A network is what devices are plugged into, such as a LAN or a VLAN. It has one or more subnets."
          action={<Button onClick={() => setAdding(true)}>Add network</Button>}
        >
          {isEmpty && !dhcpServer.disabled && (
            <Alert color="yellow" mb="xs" py="xs">
              <Group justify="space-between" gap="xs">
                <span>VyOS doesn't accept the server without a network. Add one, or remove or pause the server.</span>
                <Button
                  variant="default"
                  onClick={() => toggleDeletion(dhcpServer.queued, dhcpServerPath(), NAME)}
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
            columns={columnsFor(leases.data)}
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
                  path={dhcpNetworkPath(network.name)}
                  target={`DHCP network ${network.name}`}
                />
                <DeleteAction
                  row={network}
                  path={dhcpNetworkPath(network.name)}
                  target={`DHCP network ${network.name}`}
                />
              </>
            )}
            empty="No networks yet."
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
  const others = networks.flatMap((network) => network.subnets)
  const [nameInput, setNameInput] = useState('')
  const [subnetInput, setSubnetInput] = useState('')
  const [initialSubnet] = useState(() => ({
    ...BLANK_DHCP_SUBNET,
    subnetId: nextSubnetId(others),
    ranges: [blankDhcpRange([])],
  }))
  const [subnet, setSubnet] = useState(initialSubnet)

  const name = nameInput.trim()

  return (
    <FormDrawer
      title="Add DHCP network"
      dirty={nameInput !== '' || subnetInput !== '' || subnet !== initialSubnet}
      onSubmit={() =>
        queueChanges(dhcpSubnetToOps(name, subnetInput.trim(), undefined, subnet), {
          kind: 'new',
          text: `DHCP network ${name}`,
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

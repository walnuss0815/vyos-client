import { Alert, Badge, Button, Stack } from '@mantine/core'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntryPage from '../../components/EntryPage'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import { OptionFields, SubnetFields } from '../../components/service/DhcpFields'
import SettingsForm from '../../components/SettingsForm'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import { nextSubnetId } from '../../lib/dhcpSubnetIds'
import type { Queued } from '../../lib/queuedRows'
import {
  BLANK_DHCP_NETWORK,
  BLANK_DHCP_SUBNET,
  blankDhcpRange,
  dhcpNetworkPath,
  dhcpNetworkToOps,
  dhcpSubnetPath,
  dhcpSubnetToOps,
  parseDhcpNetworks,
  type DhcpNetworkValues,
  type DhcpOptions,
  type DhcpSubnet,
  type DhcpSubnetValues,
} from '../../lib/serviceDhcpServerForm'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

/** A subnet can have hundreds of reservations. */
const MAX_NAMES = 5

const columns: Column<DhcpSubnet>[] = [
  { label: 'Subnet', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  { label: 'ID', render: ({ subnetId }) => subnetId, mono: true },
  { label: 'Ranges', render: ({ ranges }) => ranges.map(({ start, stop }) => `${start} - ${stop}`).join(', '), mono: true },
  { label: 'Default router', render: ({ defaultRouter }) => defaultRouter, mono: true },
  { label: 'Lease time', render: ({ lease }) => `${lease || 86400} s` },
  {
    label: 'Reservations',
    render: ({ reservations }) => {
      const names = reservations.slice(0, MAX_NAMES).map(({ name, disabled }) => name + (disabled ? ' (disabled)' : ''))
      return names.join(', ') + (reservations.length > MAX_NAMES ? ` and ${reservations.length - MAX_NAMES} more` : '')
    },
    mono: true,
  },
]

const parse = (service: unknown) => parseDhcpNetworks(child(service, 'dhcp-server'))

export default function DhcpNetworkPage() {
  const { name = '' } = useParams()
  const { rows, node, loaded, isError } = useQueuedConfig('service')
  const path = dhcpNetworkPath(name)
  const networks = rows(parse, (network) => dhcpNetworkPath(network.name))
  const { committed } = node(
    (service) => parse(service).find((network) => network.name === name) ?? BLANK_DHCP_NETWORK,
    path,
  )
  const subnets = rows(
    (service) => parse(service).find((network) => network.name === name)?.subnets ?? [],
    (subnet) => dhcpSubnetPath(name, subnet.name),
  )
  const otherSubnets = networks.filter((network) => network.name !== name).flatMap((network) => network.subnets)
  const row = networks.find((network) => network.name === name)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <EntryPage
        back={{ to: '/service/dhcp-server/networks', label: 'Networks' }}
        kind="network"
        name={name}
        row={row}
        path={path}
        badges={row?.disabled && <Badge color="gray">Disabled</Badge>}
      >
        {(row) => (
          <>
            <Subnets network={name} subnets={subnets} otherSubnets={otherSubnets} />
            <Section title="Settings">
              <SettingsForm<DhcpNetworkValues>
                target={`DHCP network ${name}`}
                saved={row}
                committed={committed}
                toOps={(before, after) => dhcpNetworkToOps(name, before, after)}
              >
                {({ values, update }) => (
                  <Stack gap="sm">
                    <OptionFields
                      values={values}
                      onChange={(changed) => {
                        for (const key of Object.keys(changed) as (keyof DhcpOptions)[]) update(key, changed[key]!)
                      }}
                    />
                    <CheckField
                      label="Authoritative"
                      value={values.authoritative}
                      onChange={(value) => update('authoritative', value)}
                      hint="For the only DHCP server in this network. It then also tells devices to give up an address that is not from here."
                    />
                  </Stack>
                )}
              </SettingsForm>
            </Section>
          </>
        )}
      </EntryPage>
    </LoadState>
  )
}

interface SubnetsProps {
  /** The name of the network. */
  network: string
  subnets: Queued<DhcpSubnet>[]
  /** Those of the other networks. */
  otherSubnets: DhcpSubnet[]
}

function Subnets({ network, subnets, otherSubnets }: SubnetsProps) {
  const [form, setForm] = useState<{ subnet?: DhcpSubnet }>()
  const all = [...subnets, ...otherSubnets]

  return (
    <Section
      title="Subnets"
      help="What a subnet has set itself is used instead of the settings of the network."
      action={<Button onClick={() => setForm({})}>Add subnet</Button>}
    >
      {subnets.every((subnet) => subnet.queued === 'deleted') && (
        <Alert color="yellow" mb="xs" py="xs">
          VyOS doesn't accept a network without a subnet. Add one, or delete the network.
        </Alert>
      )}
      <DataTable
        rows={subnets}
        rowKey={(subnet) => subnet.name}
        columns={columns}
        badges={(subnet) => subnet.disabled && <Badge color="gray">Disabled</Badge>}
        actions={(subnet) => {
          const target = `subnet ${subnet.name}`
          return (
            <>
              {subnet.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ subnet })} />
              )}
              <DeleteAction row={subnet} path={dhcpSubnetPath(network, subnet.name)} target={target} />
            </>
          )
        }}
        empty="No subnets yet."
      />
      {form && (
        <SubnetForm
          network={network}
          subnet={form.subnet}
          others={all.filter((other) => other.name !== form.subnet?.name)}
          onClose={() => setForm(undefined)}
        />
      )}
    </Section>
  )
}

interface SubnetFormProps {
  network: string
  /** undefined = adding a new subnet. */
  subnet?: DhcpSubnet
  others: Queued<DhcpSubnet>[]
  onClose: () => void
}

function SubnetForm({ network, subnet, others, onClose }: SubnetFormProps) {
  const [nameInput, setNameInput] = useState(subnet?.name ?? '')
  const [initial] = useState<DhcpSubnetValues>(
    () => subnet ?? { ...BLANK_DHCP_SUBNET, subnetId: nextSubnetId(others), ranges: [blankDhcpRange([])] },
  )
  const [values, setValues] = useState(initial)

  const name = nameInput.trim()
  const ops = dhcpSubnetToOps(network, name, subnet, values)

  return (
    <FormDrawer
      title={subnet ? `Edit subnet ${name}` : 'Add subnet'}
      dirty={subnet ? ops.length > 0 : name !== '' || values !== initial}
      onSubmit={() =>
        queueChanges(ops, { kind: subnet ? 'changed' : 'new', text: `subnet ${name} of DHCP network ${network}` })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SubnetFields
            subnet={nameInput}
            onSubnetChange={setNameInput}
            isNew={!subnet}
            values={values}
            onChange={(changed) => setValues({ ...values, ...changed })}
            submitted={submitted}
            others={others}
            autoFocus
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

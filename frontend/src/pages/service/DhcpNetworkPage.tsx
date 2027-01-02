import { Alert, Badge, Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import EntryPage from '../../components/EntryPage'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import { OwnDnsUpdateFields, PingCheckField, SubnetFields } from '../../components/service/DhcpFields'
import DhcpOptionFields from '../../components/service/DhcpOptionFields'
import DhcpServerProblems from '../../components/service/DhcpServerProblems'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useDhcpScope, useDhcpServer, useOtherDhcpSubnets } from '../../hooks/useDhcpServer'
import { child } from '../../lib/configTree'
import { dhcpAccessWarning, servingSubnets } from '../../lib/dhcpAccess'
import { nextSubnetId } from '../../lib/dhcpSubnetIds'
import { descriptionError } from '../../lib/fieldChecks'
import { fieldOf, updateAll } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import {
  BLANK_DHCP_NETWORK,
  BLANK_DHCP_SUBNET,
  blankDhcpRange,
  dhcpNetworkPath,
  dhcpServerPath,
  dhcpNetworkToOps,
  dhcpSubnetPath,
  dhcpSubnetToOps,
  parseDhcpNetworks,
  type DhcpNetworkValues,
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

const descriptionColumn: Column<DhcpSubnet> = { label: 'Description', render: ({ description }) => description }

const parse = (service: unknown) => parseDhcpNetworks(child(service, 'dhcp-server'))

export default function DhcpNetworkPage() {
  const { name = '' } = useParams()
  const { base, area, inScope, pageOf, dhcpServer, rows, node, loaded, isError } = useDhcpServer()
  const path = dhcpNetworkPath(base, name)
  const networks = rows(parse, (network) => dhcpNetworkPath(base, network.name))
  const { committed } = node(
    (service) => parse(service).find((network) => network.name === name) ?? BLANK_DHCP_NETWORK,
    path,
  )
  const subnets = rows(
    (service) => parse(service).find((network) => network.name === name)?.subnets ?? [],
    (subnet) => dhcpSubnetPath(base, name, subnet.name),
  )
  const otherSubnets = networks.filter((network) => network.name !== name).flatMap((network) => network.subnets)
  const row = networks.find((network) => network.name === name)
  const access = useAccessAddresses()
  // Only what gives addresses on the router now can take them away.
  const serving =
    servingSubnets(
      dhcpServer.committed,
      node((service) => ({ networks: parse(service) }), dhcpServerPath(base)).committed.networks,
    )[name] ?? []
  const warning = dhcpAccessWarning(access.client, serving)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <EntryPage
        back={{ to: pageOf('networks'), label: 'Networks' }}
        kind="network"
        area={area}
        name={name}
        row={row}
        path={path}
        warning={warning}
        locked={access.isLoading}
        badges={row?.disabled && <Badge color="gray">Disabled</Badge>}
      >
        {(row) => (
          <>
            <DhcpServerProblems />
            <Subnets network={name} subnets={subnets} otherSubnets={otherSubnets} serving={serving} />
            <Section title="Settings">
              <SettingsForm<DhcpNetworkValues>
                target={inScope(`DHCP network ${name}`)}
                saved={row}
                committed={committed}
                toOps={(before, after) => dhcpNetworkToOps(base, name, before, after)}
                long
              >
                {(form) => {
                  const { values, update, submitted } = form
                  const field = fieldOf(form)
                  return (
                    <Stack gap="sm">
                      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                        <TextField
                          label="Description"
                          {...field('description')}
                          error={descriptionError(values.description)}
                        />
                      </SimpleGrid>
                      <DhcpOptionFields of="network" values={values} onChange={updateAll<DhcpNetworkValues>(update)} submitted={submitted} />
                      <OwnDnsUpdateFields values={values} onChange={updateAll<DhcpNetworkValues>(update)} inherited="as for the server" />
                      <Stack gap="xs">
                        <CheckField
                          label="Authoritative"
                          {...field('authoritative')}
                          hint="For the only DHCP server in this network. It then also tells devices to give up an address that is not from here."
                        />
                        <PingCheckField {...field('pingCheck')} />
                        <CheckField label="Disable this network" {...field('disabled')} />
                        {values.disabled && !committed.disabled && !access.isLoading && warning && (
                          <Alert color="red" py="xs">
                            {warning}
                          </Alert>
                        )}
                      </Stack>
                    </Stack>
                  )
                }}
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
  /** The subnets that give addresses on the router now. */
  serving: string[]
}

function Subnets({ network, subnets, otherSubnets, serving }: SubnetsProps) {
  const { base, inScope } = useDhcpScope()
  const [form, setForm] = useState<{ subnet?: DhcpSubnet }>()
  const all = [...subnets, ...otherSubnets]
  const access = useAccessAddresses()
  const addButton = <Button onClick={() => setForm({})}>Add subnet</Button>

  return (
    <Section
      title="Subnets"
      help="What a reservation has set itself is used first, then the settings of its range, its subnet and the network."
      action={addButton}
    >
      {subnets.every((subnet) => subnet.queued === 'deleted') && (
        <Alert color="yellow" mb="xs" py="xs">
          VyOS doesn't accept a network without a subnet. Add one, or delete the network.
        </Alert>
      )}
      <DataTable
        rows={subnets}
        rowKey={(subnet) => subnet.name}
        columns={subnets.some(({ description }) => description) ? [...columns, descriptionColumn] : columns}
        badges={(subnet) => subnet.disabled && <Badge color="gray">Disabled</Badge>}
        actions={(subnet) => {
          const target = inScope(`subnet ${subnet.name}`)
          return (
            <>
              {subnet.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ subnet })} />
              )}
              <DisableAction
                row={subnet}
                path={dhcpSubnetPath(base, network, subnet.name)}
                target={target}
                warning={dhcpAccessWarning(access.client, serving.includes(subnet.name) ? [subnet.name] : [])}
                locked={access.isLoading}
              />
              <DeleteAction
                row={subnet}
                path={dhcpSubnetPath(base, network, subnet.name)}
                target={target}
                warning={dhcpAccessWarning(access.client, serving.includes(subnet.name) ? [subnet.name] : [])}
                disabled={access.isLoading}
              />
            </>
          )
        }}
        empty="No subnets yet."
        emptyAction={addButton}
      />
      {form && (
        <SubnetForm
          network={network}
          subnet={form.subnet}
          others={all.filter((other) => other.name !== form.subnet?.name)}
          isServing={!!form.subnet && serving.includes(form.subnet.name)}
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
  /** Whether the subnet gives addresses on the router now. */
  isServing: boolean
  onClose: () => void
}

function SubnetForm({ network, subnet, others, isServing, onClose }: SubnetFormProps) {
  const { base, inScope } = useDhcpScope()
  const elsewhere = useOtherDhcpSubnets()
  const [nameInput, setNameInput] = useState(subnet?.name ?? '')
  const [initial] = useState<DhcpSubnetValues>(
    () =>
      subnet ?? {
        ...BLANK_DHCP_SUBNET,
        subnetId: nextSubnetId([...others, ...elsewhere]),
        ranges: [blankDhcpRange([])],
      },
  )
  const [values, setValues] = useState(initial)

  const name = nameInput.trim()
  const ops = dhcpSubnetToOps(base, network, name, subnet, values)

  return (
    <FormDrawer
      title={subnet ? `Edit subnet ${name}` : 'Add subnet'}
      dirty={subnet ? ops.length > 0 : name !== '' || values !== initial}
      onSubmit={() =>
        queueChanges(ops, { kind: subnet ? 'changed' : 'new', text: inScope(`subnet ${name} of DHCP network ${network}`) })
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
            isServing={isServing}
            autoFocus
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

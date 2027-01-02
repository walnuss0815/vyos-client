import { Alert, Badge, Button, SimpleGrid, Stack } from '@mantine/core'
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
import { NetworkInterfaceField, SubnetFields } from '../../components/service/Dhcpv6Fields'
import Dhcpv6OptionFields from '../../components/service/Dhcpv6OptionFields'
import Dhcpv6ServerProblems from '../../components/service/Dhcpv6ServerProblems'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useDhcpScope, useDhcpv6Server } from '../../hooks/useDhcpServer'
import { useOps } from '../../hooks/useOps'
import { child } from '../../lib/configTree'
import { dhcpAccessWarning, servingSubnets } from '../../lib/dhcpAccess'
import { nextSubnetId } from '../../lib/dhcpSubnetIds'
import { descriptionError } from '../../lib/fieldChecks'
import { updateAll } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import {
  BLANK_DHCPV6_NETWORK,
  BLANK_DHCPV6_SUBNET,
  blankDhcpv6Range,
  dhcpv6NetworkPath,
  dhcpv6NetworkToOps,
  dhcpv6ServerPath,
  dhcpv6SubnetPath,
  dhcpv6SubnetToOps,
  parseDhcpv6Networks,
  type Dhcpv6NetworkValues,
  type Dhcpv6Subnet,
  type Dhcpv6SubnetValues,
} from '../../lib/serviceDhcpv6ServerForm'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<Dhcpv6Subnet>[] = [
  { label: 'Subnet', render: ({ name }) => name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'ID', render: ({ subnetId }) => subnetId, mono: true },
  {
    label: 'Ranges',
    render: ({ ranges }) => ranges.map(({ start, stop, prefix }) => prefix || `${start} - ${stop}`).join(', '),
    mono: true,
  },
  { label: 'Reservations', render: ({ reservations }) => reservations.map(({ name }) => name).join(', '), mono: true },
  {
    label: 'Delegated prefixes',
    render: ({ delegations }) => delegations.map(({ prefix, prefixLength }) => `${prefix}/${prefixLength}`).join(', '),
    mono: true,
  },
]

const parse = (service: unknown) => parseDhcpv6Networks(child(service, 'dhcpv6-server'))

export default function Dhcpv6NetworkPage() {
  const { name = '' } = useParams()
  const { base, area, inScope, pageOf, dhcpv6Server, rows, node, loaded, isError } = useDhcpv6Server()
  const path = dhcpv6NetworkPath(base, name)
  const networks = rows(parse, (network) => dhcpv6NetworkPath(base, network.name))
  const { committed } = node(
    (service) => parse(service).find((network) => network.name === name) ?? BLANK_DHCPV6_NETWORK,
    path,
  )
  const subnets = rows(
    (service) => parse(service).find((network) => network.name === name)?.subnets ?? [],
    (subnet) => dhcpv6SubnetPath(base, name, subnet.name),
  )
  const otherSubnets = networks.filter((network) => network.name !== name).flatMap((network) => network.subnets)
  const row = networks.find((network) => network.name === name)
  const access = useAccessAddresses()
  // Only what gives addresses on the router now can take them away.
  const serving =
    servingSubnets(
      dhcpv6Server.committed,
      node((service) => ({ networks: parse(service) }), dhcpv6ServerPath(base)).committed.networks,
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
            <Dhcpv6ServerProblems />
            <Subnets network={name} subnets={subnets} otherSubnets={otherSubnets} serving={serving} />
            <Section title="Settings">
              <SettingsForm<Dhcpv6NetworkValues>
                target={inScope(`DHCPv6 network ${name}`)}
                saved={row}
                committed={committed}
                toOps={(before, after) => dhcpv6NetworkToOps(base, name, before, after)}
              >
                {({ values, update, hasField }) => (
                  <Stack gap="sm">
                    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                      <TextField
                        label="Description"
                        value={values.description}
                        onChange={(value) => update('description', value)}
                        error={descriptionError(values.description)}
                      />
                      <NetworkInterfaceField
                        label="Interface"
                        value={values.interface}
                        onChange={(value) => update('interface', value)}
                      />
                    </SimpleGrid>
                    <Dhcpv6OptionFields
                      of="network"
                      values={values}
                      onChange={updateAll<Dhcpv6NetworkValues>(update)}
                      hasField={hasField}
                    />
                    <CheckField
                      label="Disable this network"
                      value={values.disabled}
                      onChange={(value) => update('disabled', value)}
                    />
                    {values.disabled && !committed.disabled && !access.isLoading && warning && (
                      <Alert color="red" py="xs">
                        {warning}
                      </Alert>
                    )}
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
  subnets: Queued<Dhcpv6Subnet>[]
  /** Those of the other networks. */
  otherSubnets: Dhcpv6Subnet[]
  /** The subnets that give addresses on the router now. */
  serving: string[]
}

function Subnets({ network, subnets, otherSubnets, serving }: SubnetsProps) {
  const { base, inScope } = useDhcpScope('dhcpv6-server')
  const [form, setForm] = useState<{ subnet?: Dhcpv6Subnet }>()
  const all = [...subnets, ...otherSubnets]
  const access = useAccessAddresses()
  const addButton = <Button onClick={() => setForm({})}>Add subnet</Button>

  return (
    <Section title="Subnets" help="What a reservation has set itself is used first, then the settings of its range, its subnet and the network." action={addButton}>
      {subnets.every((subnet) => subnet.queued === 'deleted') && (
        <Alert color="yellow" mb="xs" py="xs">
          VyOS doesn't accept a network without a subnet. Add one, or delete the network.
        </Alert>
      )}
      <DataTable
        rows={subnets}
        rowKey={(subnet) => subnet.name}
        columns={columns}
        actions={(subnet) => {
          const target = inScope(`subnet ${subnet.name}`)
          return (
            <>
              {subnet.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ subnet })} />
              )}
              <DeleteAction
                row={subnet}
                path={dhcpv6SubnetPath(base, network, subnet.name)}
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
          onClose={() => setForm(undefined)}
        />
      )}
    </Section>
  )
}

interface SubnetFormProps {
  network: string
  /** undefined = adding a new subnet. */
  subnet?: Dhcpv6Subnet
  others: Queued<Dhcpv6Subnet>[]
  onClose: () => void
}

function SubnetForm({ network, subnet, others, onClose }: SubnetFormProps) {
  const { base, inScope } = useDhcpScope('dhcpv6-server')
  const [nameInput, setNameInput] = useState(subnet?.name ?? '')
  const [initial] = useState<Dhcpv6SubnetValues>(
    () => subnet ?? { ...BLANK_DHCPV6_SUBNET, subnetId: nextSubnetId(others), ranges: [blankDhcpv6Range([])] },
  )
  const [values, setValues] = useState(initial)

  const name = nameInput.trim()
  const { ops, hasField } = useOps(
    () => dhcpv6SubnetToOps(base, network, name, subnet, values),
    (clean) => setValues((v) => clean(v, subnet)),
  )

  return (
    <FormDrawer
      title={subnet ? `Edit subnet ${name}` : 'Add subnet'}
      dirty={subnet ? ops.length > 0 : name !== '' || values !== initial}
      onSubmit={() =>
        queueChanges(ops, { kind: subnet ? 'changed' : 'new', text: inScope(`subnet ${name} of DHCPv6 network ${network}`) })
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
            hasField={hasField}
            autoFocus
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

import { Alert, Anchor, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import CommitProblems from '../../components/CommitProblems'
import type { Column } from '../../components/DataTable'
import EntriesField from '../../components/EntriesField'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import EntryNameField from '../../components/EntryNameField'
import FormDrawer from '../../components/FormDrawer'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { nextNumber, numberColumn } from '../../components/vpp/natRows'
import { usePageExists } from '../../hooks/usePageExists'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries, missingError } from '../../lib/formFields'
import {
  addressCount,
  blankCgnatRule,
  blankPublicPool,
  capacityError,
  capacityOf,
  cgnatPath,
  cgnatProblems,
  cgnatRangeError,
  cgnatRuleToOps,
  cgnatStartToOps,
  cgnatToOps,
  competingSourceRules,
  customerPoolPath,
  customerPoolToOps,
  customersPerAddress,
  DEFAULT_PORTS,
  DEFAULT_PORTS_PER_CUSTOMER,
  parseCgnat,
  parseCgnatRules,
  parseCustomerPools,
  parsePublicPools,
  portRangeError,
  publicPoolPath,
  publicPoolToOps,
  type Cgnat,
  type CgnatRule,
  type CgnatStart,
  type CustomerPool,
  type PublicPool,
} from '../../lib/natCgnatForm'
import { parseNATRules } from '../../lib/natParse'
import { compareStrings } from '../../lib/sortable'
import { poolNameError } from '../../lib/vpnFields'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'CGNAT'

const PUBLIC_HINT =
  'Networks or ranges. The provider has to route them to this router, or they have to be addresses of the router.'
const CUSTOMERS_HINT =
  'Networks or ranges, usually from 100.64.0.0/10. Every address counts as a customer, also the first and last of a network.'
const PORTS_HINT =
  'How many connections of each protocol a customer can have at the same time to the same server. Fewer ports let more customers share an address.'

const nameColumn = <T extends { name: string }>(): Column<T> => ({
  label: 'Name',
  render: ({ name }) => name,
  compare: (a, b) => compareStrings(a.name, b.name),
  mono: true,
})

export default function CgnatPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('nat')
  const exists = usePageExists()
  const cgnat = node(parseCgnat, cgnatPath())
  const rules = rows(parseCgnatRules, ({ name }) => cgnatPath('rule', name))
  const publicPools = rows(parsePublicPools, ({ name }) => publicPoolPath(name))
  const customerPools = rows(parseCustomerPools, ({ name }) => customerPoolPath(name))

  const kept = {
    rules: keptEntries(rules),
    publicPools: keptEntries(publicPools),
    customerPools: keptEntries(customerPools),
  }
  const { sourceRules } = node((nat) => ({ sourceRules: parseNATRules('source', nat) }), ['nat', 'source'])
  const customers = kept.customerPools
    .filter(({ name }) => kept.rules.some((rule) => rule.customers === name))
    .flatMap(({ ranges }) => ranges)
  const competing = competingSourceRules(customers, sourceRules)

  const customersOf = ({ customers }: CgnatRule) => kept.customerPools.find(({ name }) => name === customers)
  const publicPoolOf = ({ publicPool }: CgnatRule) => kept.publicPools.find(({ name }) => name === publicPool)
  const ruleColumns: Column<CgnatRule>[] = [
    numberColumn(),
    { label: 'Customers', render: ({ customers }) => customers, mono: true },
    { label: 'Public addresses', render: ({ publicPool }) => publicPool, mono: true },
    {
      label: 'In use',
      render: (rule) => {
        const [own, pool] = [customersOf(rule), publicPoolOf(rule)]
        return own && pool && `${addressCount(own.ranges)} customers, room for ${capacityOf(pool)}`
      },
    },
  ]
  // VyOS does this for every change below `pool`, also for a new one that no rule uses yet.
  const poolWarning = (isNew: boolean) =>
    cgnat.committed.enabled &&
    `VyOS ends all connections of the customers${isNew ? '' : ', and they can get another address and other ports'}.`
  const usedBy = (names: string[]) =>
    names.length > 0
      ? `Used by rule ${new Intl.ListFormat('en').format(names)}. VyOS rejects the commit until nothing uses it.`
      : undefined
  // Also for a pool that no rule uses: deleting it is a change below `pool` too.
  const deleteWarning = (names: string[]) =>
    usedBy(names) ?? (cgnat.committed.enabled ? 'VyOS ends all connections of the customers.' : undefined)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load NAT configuration.">
      <Stack gap="md">
        <Text size="sm">
          For providers: many customers share a few public addresses. Each always gets the same address and range of
          ports, so that it is known who used which port.{' '}
          {exists('/system/vpp/cgnat') && (
            <>
              The{' '}
              <Anchor component={Link} to="/system/vpp/cgnat" inherit>
                CGNAT of VPP
              </Anchor>{' '}
              is something else, for network cards that VPP has taken over.{' '}
            </>
          )}
          For your own network, a source rule is enough.
        </Text>
        <ServiceSwitch
          name={NAME}
          path={cgnatPath()}
          service={cgnat}
          start={(onClose) => <StartForm onClose={onClose} />}
          warning="The customers can't reach the internet anymore, unless a source rule translates them."
        >
          <div>
            <CommitProblems problems={cgnatProblems(kept)} />
            {competing.length > 0 && (
              <Alert color="yellow" py="xs" mb="md">
                Source rule {new Intl.ListFormat('en').format(competing.map(({ number }) => number))} can also translate
                these customers. Then the one that was changed last wins, which can be different after a restart. Exclude{' '}
                {new Intl.ListFormat('en').format(customers)} with a rule before it, under{' '}
                <Anchor component={Link} to="/nat/source" inherit>
                  Source
                </Anchor>
                .
              </Alert>
            )}
            <EntryList
              title="Rules"
              help="Which customers share which public addresses. This counts for everything they send through this router, also to your own networks."
              noun="rule"
              area={NAME}
              rows={rules}
              path={(name) => cgnatPath('rule', name)}
              columns={ruleColumns}
              form={(rule, onClose) => (
                <EntryDrawer
                  noun="rule"
                  area={NAME}
                  nameLabel="Rule number"
                  checkName={(name) => numberError(name, 1, 999999)}
                  entry={rule}
                  blank={blankCgnatRule(nextNumber(rules))}
                  rows={rules}
                  toOps={cgnatRuleToOps}
                  onClose={onClose}
                >
                  {(form) => {
                    const field = fieldOf(form)
                    const [own, pool] = [customersOf(form.values), publicPoolOf(form.values)]
                    const select = (label: string, key: 'customers' | 'publicPool', names: string[]) => (
                      <SelectField
                        label={label}
                        required
                        options={names}
                        empty={names.length > 0 ? 'Choose a pool' : 'No pool yet'}
                        {...field(key)}
                        error={
                          (form.submitted && !form.values[key] && 'Choose a pool. Add one below first if there is none.') ||
                          missingError(form.values[key], names, 'pool')
                        }
                      />
                    )
                    return (
                      <>
                        {select('Customers', 'customers', kept.customerPools.map(({ name }) => name))}
                        {select('Public addresses', 'publicPool', kept.publicPools.map(({ name }) => name))}
                        {own && pool && (
                          <Text size="sm" c={capacityError(own.ranges, pool) && 'var(--mantine-color-error)'}>
                            {capacityError(own.ranges, pool) ??
                              `${addressCount(own.ranges)} customers, and room for ${capacityOf(pool)}.`}
                          </Text>
                        )}
                      </>
                    )
                  }}
                </EntryDrawer>
              )}
            />
            <EntryList
              title="Customers"
              noun="customer pool"
              area={NAME}
              rows={customerPools}
              path={(name) => customerPoolPath(name)}
              columns={[
                nameColumn<CustomerPool>(),
                { label: 'Addresses', render: ({ ranges }) => ranges.join(', ') || 'none', mono: true },
                { label: 'Customers', render: ({ ranges }) => String(addressCount(ranges)) },
              ]}
              warning={(pool) => deleteWarning(kept.rules.filter((rule) => rule.customers === pool.name).map(({ name }) => name))}
              form={(pool, onClose) => (
                <EntryDrawer
                  noun="customer pool"
                  area={NAME}
                  namePlaceholder="customers"
                  checkName={poolNameError}
                  entry={pool}
                  blank={{ name: '', ranges: [] }}
                  rows={customerPools}
                  toOps={customerPoolToOps}
                  warning={poolWarning(!pool)}
                  onClose={onClose}
                >
                  {({ values, update, submitted }) => (
                    <>
                      <CustomersField
                        value={values.ranges}
                        onChange={(ranges) => update('ranges', ranges)}
                        submitted={submitted}
                      />
                      <Text size="sm">{addressCount(values.ranges)} customers</Text>
                    </>
                  )}
                </EntryDrawer>
              )}
            />
            <EntryList
              title="Public addresses"
              noun="public pool"
              area={NAME}
              rows={publicPools}
              path={(name) => publicPoolPath(name)}
              columns={[
                nameColumn<PublicPool>(),
                {
                  label: 'Addresses',
                  render: ({ ranges }) => ranges.map(({ range }) => range).join(', ') || 'none',
                  mono: true,
                },
                { label: 'Ports', render: ({ ports }) => ports || DEFAULT_PORTS, mono: true },
                {
                  label: 'For each customer',
                  render: ({ portsPerCustomer }) => `${portsPerCustomer || DEFAULT_PORTS_PER_CUSTOMER} ports`,
                },
                { label: 'Room for', render: (pool) => `${capacityOf(pool)} customers` },
              ]}
              warning={(pool) =>
                deleteWarning(kept.rules.filter((rule) => rule.publicPool === pool.name).map(({ name }) => name))
              }
              form={(pool, onClose) => (
                <EntryDrawer
                  noun="public pool"
                  area={NAME}
                  namePlaceholder="public"
                  checkName={poolNameError}
                  entry={pool}
                  blank={blankPublicPool()}
                  rows={publicPools}
                  toOps={publicPoolToOps}
                  warning={poolWarning(!pool)}
                  onClose={onClose}
                >
                  {(form) => <PublicPoolFields {...form} />}
                </EntryDrawer>
              )}
            />
            <Section title="Settings">
              <SettingsForm<Cgnat> target={NAME} saved={cgnat} committed={cgnat.committed} toOps={cgnatToOps}>
                {(form) => (
                  <CheckField
                    label="Log the addresses and ports of all customers"
                    {...fieldOf(form)('log')}
                    hint="One line for each customer, each time CGNAT is changed. This way you can tell later who had a port at a certain time. It is not a log of connections."
                  />
                )}
              </SettingsForm>
            </Section>
          </div>
        </ServiceSwitch>
      </Stack>
    </LoadState>
  )
}

interface CustomersFieldProps {
  value: string[]
  onChange: (value: string[]) => void
  submitted: boolean
}

function CustomersField({ value, onChange, submitted }: CustomersFieldProps) {
  return (
    <ListField
      label="Addresses of the customers"
      required
      placeholder="100.64.0.0/24"
      value={value}
      onChange={onChange}
      check={cgnatRangeError}
      error={submitted && value.length === 0 && 'Enter at least one network or range.'}
      hint={CUSTOMERS_HINT}
    />
  )
}

/** Such as "Room for 128 customers: 32 on each of 4 addresses." */
function Room({ pool }: { pool: PublicPool }) {
  const each = customersPerAddress(pool)
  const addresses = addressCount(pool.ranges.map(({ range }) => range))
  if (addresses === 0) return <Text size="sm">{each} customers on each address</Text>
  return (
    <Text size="sm">
      Room for {capacityOf(pool)} customers: {each} on {addresses === 1 ? 'the address' : `each of ${addresses} addresses`}
    </Text>
  )
}

interface PublicPoolFieldsProps {
  values: PublicPool
  update: <K extends keyof PublicPool>(key: K, value: PublicPool[K]) => void
  submitted: boolean
}

function PublicPoolFields(form: PublicPoolFieldsProps) {
  const { values, submitted } = form
  const field = fieldOf(form)
  return (
    <>
      <EntriesField
        legend="Addresses"
        entryName="range"
        entries={values.ranges}
        onChange={(ranges) => form.update('ranges', ranges)}
        blank={() => ({ range: '', order: '' })}
        error={submitted && values.ranges.length === 0 && 'Add at least one network or range.'}
      >
        {({ range, order }, change, isNew) => (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <EntryNameField
              label="Network or range"
              names={values.ranges.map((other) => other.range)}
              value={range}
              onChange={(range) => change({ range })}
              isNew={isNew}
              submitted={submitted}
              placeholder="192.0.2.0/28"
              check={cgnatRangeError}
              hint={PUBLIC_HINT}
            />
            <TextField
              label="Order"
              inputMode="numeric"
              placeholder="last"
              value={order}
              onChange={(order) => change({ order })}
              error={numberError(order, 1, 999999)}
              hint="With several ranges, lower numbers are given out first."
            />
          </SimpleGrid>
        )}
      </EntriesField>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Ports for each customer"
          inputMode="numeric"
          placeholder={DEFAULT_PORTS_PER_CUSTOMER}
          {...field('portsPerCustomer')}
          error={numberError(values.portsPerCustomer, 1, 65535)}
          hint={PORTS_HINT}
        />
        <TextField
          label="Ports to give out"
          placeholder={DEFAULT_PORTS}
          {...field('ports')}
          error={portRangeError(values.ports)}
          hint="The range of each public address that customers share."
        />
      </SimpleGrid>
      <Room pool={values} />
    </>
  )
}

const blankStart: CgnatStart = { customers: [], publicRanges: [], portsPerCustomer: '' }

function StartForm({ onClose }: { onClose: () => void }) {
  const [values, setValues] = useState(blankStart)
  const { customers, publicRanges, portsPerCustomer } = values
  const pool = {
    ...blankPublicPool(),
    ranges: publicRanges.map((range) => ({ range, order: '' })),
    portsPerCustomer: numberError(portsPerCustomer, 1, 65535) ? '' : portsPerCustomer,
  }

  return (
    <FormDrawer
      title={`Switch on ${NAME}`}
      dirty={JSON.stringify(values) !== JSON.stringify(blankStart)}
      onSubmit={() => queueChanges(cgnatStartToOps(values), { kind: 'new', text: NAME })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <CustomersField
            value={customers}
            onChange={(customers) => setValues((v) => ({ ...v, customers }))}
            submitted={submitted}
          />
          <ListField
            label="Public addresses"
            required
            placeholder="192.0.2.0/28"
            value={publicRanges}
            onChange={(publicRanges) => setValues((v) => ({ ...v, publicRanges }))}
            check={cgnatRangeError}
            error={
              publicRanges.length === 0
                ? submitted && 'Enter at least one network or range.'
                : customers.length > 0 && capacityError(customers, pool)
            }
            hint={PUBLIC_HINT}
          />
          <TextField
            label="Ports for each customer"
            inputMode="numeric"
            placeholder={DEFAULT_PORTS_PER_CUSTOMER}
            value={portsPerCustomer}
            onChange={(portsPerCustomer) => setValues((v) => ({ ...v, portsPerCustomer }))}
            error={numberError(portsPerCustomer, 1, 65535)}
            hint={PORTS_HINT}
          />
          <Room pool={pool} />
        </Stack>
      )}
    </FormDrawer>
  )
}

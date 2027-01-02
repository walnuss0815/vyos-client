import { Alert, SimpleGrid, Stack } from '@mantine/core'
import CheckField from '../../components/CheckField'
import type { Column } from '../../components/DataTable'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import FlagSelectField from '../../components/FlagSelectField'
import ListField from '../../components/ListField'
import OptionalFieldset from '../../components/OptionalFieldset'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import { OptionGroup } from '../../components/system/OptionGroup'
import TextField from '../../components/TextField'
import { ExclusionList, NatSidesFields, NatTimeoutFields } from '../../components/vpp/NatFields'
import { nextNumber, numberColumn, PROTOCOLS, ruleNumberProps, withPort } from '../../components/vpp/natRows'
import { UNKNOWN_CONNECTION, useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useVpp, useVppInterfaceError } from '../../hooks/useVpp'
import { descriptionError, ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries } from '../../lib/formFields'
import { addressBar } from '../../lib/addressBar'
import { appPort } from '../../lib/natWarnings'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  blankNat44Rule,
  coversPort,
  hasPool,
  nat44Path,
  nat44RuleToOps,
  nat44ToOps,
  parseExclusions,
  parseNat44,
  parseNat44Rules,
  poolAddressError,
  portWithProtocolError,
  twiceNatError,
  wholeInterfaceError,
  type Nat44,
  type Nat44Rule,
  type NatExclusion,
} from '../../lib/vppNatForm'

const ruleColumns: Column<Nat44Rule>[] = [
  numberColumn(),
  { label: 'Outside', render: ({ externalAddress, externalPort }) => withPort(externalAddress, externalPort), mono: true },
  { label: 'Inside', render: ({ localAddress, localPort }) => withPort(localAddress, localPort), mono: true },
  { label: 'Protocol', render: ({ protocol }) => protocol || 'all' },
  { label: 'Description', render: ({ description }) => description },
]

/** Which interfaces an exclusion keeps open for this app, and whether the browser is
 * connected through one. */
function useAppAccess() {
  const { connection, unknown, loading } = useConnectionWarnings(useQueuedConfig('interfaces').data?.data)
  const interfaces = useInterfaces().data ?? []
  const bar = addressBar(window.location.hostname)
  const host = bar.kind === 'address' ? bar.address : undefined

  function isOpen(name: string, exclusion: NatExclusion) {
    const address = exclusion.localAddress.trim()
    const own = interfaces.find((iface) => iface.name === name)?.addresses.map((other) => other.address) ?? []
    const isMeant = address
      ? connection(name) && host
        ? // Another address of the router doesn't help the browser.
          address === host
        : own.includes(address) || (!!unknown(name) && address === host)
      : exclusion.externalInterface === name
    return isMeant && coversPort(exclusion, appPort(window.location))
  }
  return { connection, unknown, loading, isOpen }
}

export default function VppNat44Page() {
  const { node, rows } = useVpp()
  const nat44 = node(parseNat44, nat44Path())
  const rules = rows(parseNat44Rules, ({ name }) => nat44Path('static', 'rule', name))
  const exclusions = rows(
    (vpp) => parseExclusions(vpp, 'nat44'),
    ({ name }) => nat44Path('exclude', 'rule', name),
  )
  const { connection, unknown, loading, isOpen } = useAppAccess()

  /** Asks before the last exclusion goes that keeps this app reachable. */
  function exclusionWarning(exclusion: NatExclusion) {
    const others = keptEntries(exclusions).filter(({ name }) => name !== exclusion.name)
    const closed = nat44.outside.filter(
      (name) => isOpen(name, exclusion) && !others.some((other) => isOpen(name, other)),
    )
    const own = closed.map(connection).find(Boolean)
    if (own) return `${own} Without this exclusion, NAT44 cuts you off.`
    const possible = closed.find(unknown)
    return possible && `${UNKNOWN_CONNECTION} If it is ${possible}, NAT44 cuts you off without this exclusion.`
  }

  const form = (onClose?: () => void) => (
    <Nat44Form nat44={nat44} hasRules={rules.some(({ queued }) => queued !== 'deleted')} exclusions={exclusions} onClose={onClose} />
  )

  return (
    <Stack gap="lg">
      <ServiceSwitch
        name="NAT44"
        help="Lets devices on inside interfaces reach the outside with a shared IPv4 address. The rules under NAT don't apply between cards of VPP."
        path={nat44Path()}
        service={nat44}
        start={form}
      />
      <div>
        <EntryList
          title="Static rules"
          help="A fixed address or port outside for a device inside, such as for a server."
          noun="static rule"
          area="NAT44"
          rows={rules}
          path={(name) => nat44Path('static', 'rule', name)}
          columns={ruleColumns}
          form={(entry, onClose) => <RuleForm rule={entry} rules={rules} nat44={nat44} onClose={onClose} />}
        />
        <ExclusionList area="NAT44" rows={exclusions} path={nat44Path('exclude', 'rule')} withInterface warning={exclusionWarning} loading={loading} />
      </div>
      {nat44.enabled && <Section title="Settings">{form()}</Section>}
    </Stack>
  )
}

interface Nat44FormProps {
  nat44: QueuedNode<Nat44>
  hasRules: boolean
  exclusions: Queued<NatExclusion>[]
  onClose?: () => void
}

function Nat44Form({ nat44, hasRules, exclusions, onClose }: Nat44FormProps) {
  const { names } = useVpp()
  const { connection, unknown, isOpen } = useAppAccess()
  const notInVpp = useVppInterfaceError()
  const poolInterfaces = names.filter((name) => !wholeInterfaceError(name))
  const checkPool = (name: string) => wholeInterfaceError(name) ?? notInVpp(name)
  const kept = keptEntries(exclusions)

  return (
    <SettingsForm<Nat44>
      target="NAT44"
      saved={nat44}
      committed={nat44.committed}
      toOps={nat44ToOps}
      onClose={onClose}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        const closed = values.outside.filter((name) => !kept.some((exclusion) => isOpen(name, exclusion)))
        const own = closed.map(connection).find(Boolean)
        const reason = own ?? (closed.some(unknown) ? UNKNOWN_CONNECTION : undefined)

        return (
          <Stack gap="sm">
            {closed.length > 0 && (
              <Alert color="red" py="xs" title={own ? 'You will lose access' : reason && 'You can lose access'}>
                {reason && `${reason} `}
                From outside, the router itself can&apos;t be reached through{' '}
                {new Intl.ListFormat('en').format(closed)} anymore: no VPN, SSH or this app. Add an exclusion on this page for
                each service that has to stay reachable, with the interface, the protocol and the port
                {reason ? ', and use Safe apply.' : '.'}
              </Alert>
            )}
            <NatSidesFields
              form={form}
              exclusive={false}
              hints={{ inside: 'Such as those of your LAN.', outside: 'Such as the one to your provider.' }}
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <ListField
                label="Translate to the address of"
                placeholder="eth2"
                suggestions={poolInterfaces}
                {...field('poolInterfaces')}
                check={checkPool}
                error={
                  submitted && !hasPool(values) && !hasRules && 'Enter an interface or an address, or add a static rule first.'
                }
                hint="Usually the outside interface. It needs an address before the commit."
              />
              <ListField
                label="Or to these addresses"
                placeholder="198.51.100.10-198.51.100.12"
                {...field('poolAddresses')}
                check={poolAddressError}
              />
            </SimpleGrid>
            <NatTimeoutFields form={form} />
            <OptionGroup
              legend="Limit and second translation"
              values={[values.sessionLimit, values.twicePoolInterfaces, values.twicePoolAddresses]}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <ListField
                  label="Second address of"
                  placeholder="eth1"
                  suggestions={poolInterfaces}
                  {...field('twicePoolInterfaces')}
                  check={checkPool}
                  hint="For static rules that also translate the source of what comes from outside (twice NAT). The device inside then answers through this router."
                />
                <ListField
                  label="Or these second addresses"
                  placeholder="192.168.1.250"
                  {...field('twicePoolAddresses')}
                  check={poolAddressError}
                />
                <TextField
                  label="Connections for each core"
                  inputMode="numeric"
                  placeholder="64512"
                  {...field('sessionLimit')}
                  error={numberError(values.sessionLimit, 1, 4_294_967_295)}
                  hint="At most. Further ones don't work until others end."
                />
              </SimpleGrid>
            </OptionGroup>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

interface RuleFormProps {
  rule: Nat44Rule | undefined
  rules: Queued<Nat44Rule>[]
  nat44: Nat44
  onClose: () => void
}

function RuleForm({ rule, rules, nat44, onClose }: RuleFormProps) {
  return (
    <EntryDrawer
      noun="static rule"
      area="NAT44"
      entry={rule}
      blank={blankNat44Rule(nextNumber(rules))}
      {...ruleNumberProps(rules)}
      toOps={nat44RuleToOps}
      onClose={onClose}
    >
      {(form) => {
        const { values, update, submitted } = form
        const field = fieldOf(form)
        const { localPort, externalPort, protocol } = values
        const addressError = (address: string) =>
          address.trim() ? ipAddressError(address, 'IPv4') : submitted && 'Enter an address.'
        const portError = (port: string, other: string) =>
          (submitted || port || other) && portWithProtocolError(port, protocol)
        const options = values.twiceNat || values.selfTwiceNat || values.outToInOnly || values.twiceNatAddress

        return (
          <>
            <SelectField label="Protocol" {...PROTOCOLS} {...field('protocol')} />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Outside address"
                required
                placeholder="198.51.100.10"
                {...field('externalAddress')}
                error={addressError(values.externalAddress)}
              />
              <TextField
                label="Outside port"
                inputMode="numeric"
                placeholder="all"
                {...field('externalPort')}
                error={portError(externalPort, localPort)}
                hint="Without ports, the whole address belongs to the device."
              />
              <TextField
                label="Inside address"
                required
                placeholder="192.168.1.10"
                {...field('localAddress')}
                error={addressError(values.localAddress)}
              />
              <TextField
                label="Inside port"
                inputMode="numeric"
                placeholder="all"
                {...field('localPort')}
                error={portError(localPort, externalPort)}
              />
            </SimpleGrid>
            <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />
            <OptionalFieldset legend="Second translation and direction" empty={!options}>
              <Stack gap="xs">
                <FlagSelectField
                  label="Also translate the source"
                  choices={{ 'For everything from outside': ['twiceNat'], 'Only for the device itself': ['selfTwiceNat'] }}
                  values={values}
                  onChange={({ twiceNat, selfTwiceNat }) => {
                    update('twiceNat', twiceNat)
                    update('selfTwiceNat', selfTwiceNat)
                  }}
                  empty="No"
                  hint="The device then sees an address of the router instead of the real sender. The second choice is for a device that calls itself by its outside address."
                  error={twiceNatError(values, nat44)}
                />
                <TextField
                  label="With this second address"
                  placeholder="any of the pool"
                  {...field('twiceNatAddress')}
                  error={
                    ipAddressError(values.twiceNatAddress, 'IPv4') ??
                    (values.twiceNatAddress.trim() &&
                      !values.twiceNat &&
                      !values.selfTwiceNat &&
                      'Only if the source is translated too.')
                  }
                />
                <CheckField
                  label="Only from outside to inside"
                  {...field('outToInOnly')}
                  hint="Connections that the device opens itself don't use this rule."
                />
              </Stack>
            </OptionalFieldset>
          </>
        )
      }}
    </EntryDrawer>
  )
}

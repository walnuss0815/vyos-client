import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useIsSince } from '../../hooks/useIsSince'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { useRulesetNames } from '../../hooks/useRulesetNames'
import { descriptionError, domainError, ipAddressError, ipv4Error, macError, portListError } from '../../lib/fieldChecks'
import { isIpv6Match, isMacAddress } from '../../lib/firewallGroupForm'
import { rulePath, rulesetTitle, type RulesetRef } from '../../lib/firewallParse'
import {
  blankRuleFormValues,
  GRE_KEY_PATH,
  ruleAbilities,
  ruleFormToOps,
  ruleToFormValues,
  usesGre,
  type RuleAbilities,
  type RuleFormValues,
} from '../../lib/firewallRuleForm'
import { FAMILY_LABELS, type FirewallRule, type MatchFormValues, type RuleFamily } from '../../lib/firewallTypes'
import { get, type Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { hasOtherConditions } from '../../lib/ruleSummary'
import { queueChanges } from '../../store/pendingChanges'
import FirewallGroupField from '../FirewallGroupField'
import FormDrawer from '../FormDrawer'
import OptionalFieldset from '../OptionalFieldset'
import RouteTargetFields from '../policy/RouteTargetFields'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import GeoipFields from './GeoipFields'
import {
  ActionFields,
  AddToGroupFields,
  ChangeFields,
  ConnectionFields,
  EthernetFields,
  GreFields,
  IcmpTcpFields,
  LimitFields,
  OtherMatchFields,
  PacketFields,
  RuleStateFields,
} from './RuleFields'

const PROTOCOLS = {
  ipv4: ['all', 'tcp', 'udp', 'tcp_udp', 'icmp', 'gre', 'esp', 'ah'],
  ipv6: ['all', 'tcp', 'udp', 'tcp_udp', 'ipv6-icmp', 'gre', 'esp', 'ah'],
  bridge: ['all', 'tcp', 'udp', 'tcp_udp', 'icmp', 'ipv6-icmp', 'gre', 'esp', 'ah'],
}
// VyOS turns the numbers of tcp and udp into their names, but not in policy
// routes.
const PROTOCOLS_WITH_PORTS = ['tcp', 'udp', 'tcp_udp']
const GRE = ['gre', '47']

interface RuleFormProps {
  rulesetRef: RulesetRef
  /** undefined = creating a new rule. */
  rule?: FirewallRule
  /** All rules of the ruleset. */
  rules: Queued<FirewallRule>[]
  /** Warns that the rule can cut off the access to this app. */
  warning?: string
  onClose: () => void
}

/** The drawer to add or edit a rule of the firewall or of a policy route. */
export default function RuleForm({ rulesetRef, rule, rules, warning, onClose }: RuleFormProps) {
  const [ruleNumber, setRuleNumber] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState(rule ? ruleToFormValues(rule) : blankRuleFormValues())
  const jumpTargets = useRulesetNames(rulesetRef.family).filter(
    (name) => rulesetRef.kind !== 'custom' || name !== rulesetRef.id,
  )

  const { family } = rulesetRef
  const number = ruleNumber.trim()
  const name = `${rulesetTitle(rulesetRef)} rule ${number}`
  const path = rulePath(rulesetRef, number)
  const ops = ruleFormToOps(path, family, rule?.raw, values)
  const can = ruleAbilities(rulesetRef, useRouterOptions().has)
  const mixesCountries = !useIsSince(2026, 11)
  const hasGreKey = get(rule?.raw, GRE_KEY_PATH) !== undefined
  const needsGre = usesGre(values, hasGreKey)
  const { source, destination } = values
  const usesPorts = [source.port, source.portGroup, destination.port, destination.portGroup].some((port) => port.trim())

  const sides = [source, destination]
  // VyOS then looks for an IPv6 ruleset.
  const hasOnlyIpv6Groups =
    sides.some((side) => side.ipv6AddressGroup.trim() || side.ipv6NetworkGroup.trim()) &&
    !sides.some((side) => side.addressGroup.trim() || side.networkGroup.trim())

  const blocks = ['drop', 'reject'].includes(values.action)

  const change = (changes: Partial<RuleFormValues>) => setValues((v) => ({ ...v, ...changes }))
  const fields = { family, can, values, onChange: change }
  const update = <K extends keyof RuleFormValues>(key: K, value: RuleFormValues[K]) => change({ [key]: value })

  function icmpError(icmp: string, others: string[], conditions: string[]) {
    const protocol = values.protocol.trim()
    const accepts = can.isPolicy ? protocol === icmp : ['', 'all', icmp, ...others].includes(protocol)
    if (conditions.some((value) => value.trim()) && !accepts && (can.isPolicy || !protocol.startsWith('!'))) {
      return `An ICMP${family === 'bridge' && icmp !== 'icmp' ? 'v6' : ''} type or code needs ${icmp}.`
    }
  }

  function protocolError() {
    const protocol = values.protocol.trim()
    const icmp = icmpProtocol(family, can)

    if (family === 'ipv6' && protocol === 'icmp') return `Use ${icmp} for IPv6.`
    if (family === 'ipv4' && ['ipv6-icmp', 'icmpv6'].includes(protocol)) return 'Use icmp for IPv4.'
    const numbered = (names: string[], ...numbers: string[]) => (can.isPolicy ? names : [...names, ...numbers])
    const isTcp = numbered(['tcp'], '6').includes(protocol)
    if (values.action === 'synproxy' && !isTcp) return 'synproxy needs tcp.'
    if (values.tcpFlags.length + values.tcpFlagsUnset.length > 0 && !isTcp) return 'TCP flags need tcp.'
    const icmpProblem =
      icmpError(icmp, family === 'ipv6' ? ['icmpv6', '58'] : ['1'], [values.icmpTypeName, values.icmpType, values.icmpCode]) ??
      icmpError('ipv6-icmp', ['icmpv6', '58'], [values.icmpv6TypeName, values.icmpv6Type, values.icmpv6Code])
    if (icmpProblem) return icmpProblem
    if (needsGre && !GRE.includes(protocol)) return 'The GRE conditions need gre.'
    if (usesPorts && !numbered(PROTOCOLS_WITH_PORTS, '6', '17').includes(protocol)) return 'Ports need tcp, udp or tcp_udp.'
  }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, { kind: rule ? 'changed' : 'new', text: `${name}${description && `: ${description}`}` })
  }

  return (
    <FormDrawer
      title={rule ? `Edit rule ${number}` : 'Add rule'}
      dirty={ops.length > 0}
      numbered
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {warning && (
            <Alert color="yellow" py="xs">
              {warning}
            </Alert>
          )}
          {rule && hasOtherConditions(rule) && (
            <Alert color="blue" py="xs">
              This rule has other conditions that this form doesn't show. They stay as they are. You find them in the
              Config Tree.
            </Alert>
          )}
          <Fieldset legend="General">
            <Stack gap="xs">
              <TextField
                label="Description"
                data-autofocus
                value={values.description}
                onChange={(value) => update('description', value)}
                error={descriptionError(values.description)}
              />
              <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs" verticalSpacing="xs">
                <TextField
                  label="Rule number"
                  inputMode="numeric"
                  locked={!!rule}
                  value={ruleNumber}
                  onChange={setRuleNumber}
                  error={!rule && ruleNumberError(ruleNumber, rules)}
                  hint={rule ? undefined : 'Rules are checked from the lowest to the highest number.'}
                />
                <SelectField
                  label="Action"
                  required={!can.isPolicy}
                  options={can.actions}
                  empty={can.isPolicy ? 'none' : 'Choose one'}
                  value={values.action}
                  onChange={(value) => update('action', value)}
                  error={submitted && !can.isPolicy && !values.action && 'Choose an action.'}
                  hint={can.isPolicy ? POLICY_ACTION_HINT : actionHint(can, family)}
                />
                <SuggestField
                  label="Protocol"
                  placeholder="all"
                  suggestions={PROTOCOLS[family].map((name) => (name === 'ipv6-icmp' && can.isPolicy ? 'icmpv6' : name))}
                  value={values.protocol}
                  onChange={(value) => update('protocol', value)}
                  error={protocolError()}
                />
              </SimpleGrid>
              {values.action === 'jump' && (
                <SuggestField
                  label="Jump target"
                  required
                  suggestions={jumpTargets}
                  value={values.jumpTarget}
                  onChange={(value) => update('jumpTarget', value)}
                  error={
                    (submitted && !values.jumpTarget.trim() && 'Enter a ruleset.') ||
                    (hasOnlyIpv6Groups &&
                      "VyOS can't jump in a rule with an IPv6 group. Use an IPv6 address, or the group in the other ruleset.")
                  }
                  hint={`The custom ${FAMILY_LABELS[family]} ruleset that checks matching traffic further.${
                    can.isRaw
                      ? ' It must not depend on connection states, which are not known here: invalid matches everything, the others nothing.'
                      : ''
                  }`}
                />
              )}
              <ActionFields {...fields} submitted={submitted} />
            </Stack>
          </Fieldset>

          {can.has('setTable') && family !== 'bridge' && (
            <RouteTargetFields {...fields} family={family} isNew={!rule} number={number} rules={rules} submitted={submitted} />
          )}
          {!can.isPolicy && <ConnectionFields {...fields} />}
          {family === 'bridge' && <EthernetFields {...fields} />}
          <MatchFields
            legend="Source"
            family={family}
            can={can}
            values={source}
            onChange={(match) => update('source', match)}
            blocks={blocks}
            guardsRouter={!!warning}
          />
          <MatchFields
            legend="Destination"
            family={family}
            can={can}
            values={destination}
            onChange={(match) => update('destination', match)}
            blocks={blocks}
            guardsRouter={!!warning}
          />
          {mixesCountries && source.countries.length > 0 && destination.countries.length > 0 && (
            <Alert color="yellow" py="xs">
              This version of VyOS mixes up the countries of the source and the destination. Use two rules.
            </Alert>
          )}
          {can.isPolicy && <ConnectionFields {...fields} />}

          <LimitFields {...fields} />
          <IcmpTcpFields {...fields} />
          {can.has('greVersion') && (needsGre || GRE.includes(values.protocol.trim())) && (
            <GreFields {...fields} hasKey={hasGreKey} keyPath={[...path, ...GRE_KEY_PATH]} />
          )}
          <PacketFields {...fields} />
          <OtherMatchFields {...fields} submitted={submitted} />
          {can.has('setMark') && <ChangeFields {...fields} />}
          <AddToGroupFields {...fields} />
          <RuleStateFields {...fields} />
        </Stack>
      )}
    </FormDrawer>
  )
}

const POLICY_ACTION_HINT =
  'Usually empty: a rule with a routing table decides where the traffic goes, and one without goes on with the next rule. Without a table, accept and return make an exception from later rules: the normal route applies. drop discards silently, reject also tells the sender.'

function actionHint({ actions, isRaw }: RuleAbilities, family: RuleFamily) {
  const has = (action: string) => actions.includes(action)
  return [
    (isRaw || family === 'bridge') && 'accept ends only this ruleset: the others still check the traffic.',
    has('reject') ? 'drop discards silently, reject also tells the sender.' : 'drop discards silently.',
    has('jump')
      ? 'continue goes on with the next rule, jump with another ruleset, and return goes back from there.'
      : 'continue goes on with the next rule, return with the default action.',
    'queue hands the packet to a program on the router.',
    has('notrack') && 'notrack leaves the packet out of connection tracking and goes on with the next rule.',
    has('offload') && 'offload forwards the rest of a connection faster and goes on with the next rule.',
    has('synproxy') && 'synproxy protects servers against floods of TCP connections.',
  ]
    .filter(Boolean)
    .join(' ')
}

/** VyOS knows the same protocol by two names, and policy routes only accept
 * this one together with an ICMP type. */
const icmpProtocol = (family: RuleFamily, can: RuleAbilities) =>
  family !== 'ipv6' ? 'icmp' : can.isPolicy ? 'icmpv6' : 'ipv6-icmp'

interface MatchFieldsProps {
  legend: 'Source' | 'Destination'
  family: RuleFamily
  can: RuleAbilities
  values: MatchFormValues
  onChange: (values: MatchFormValues) => void
  /** Whether the rule drops or rejects what it matches. */
  blocks: boolean
  /** Whether the ruleset decides who reaches the router. */
  guardsRouter: boolean
}

type TextKey = { [K in keyof MatchFormValues]: MatchFormValues[K] extends string ? K : never }[keyof MatchFormValues]

function MatchFields({ legend, family, can, values, onChange, blocks, guardsRouter }: MatchFieldsProps) {
  const isIpv6 = family === 'ipv6'
  const isBridge = family === 'bridge'
  const rejectsRawFqdn = !useIsSince(2026, 11)
  const hasMac = can.has('macAddress')
  const isSet = (key: keyof MatchFormValues) => values[key] !== false && String(values[key]).trim() !== ''
  const field = (key: TextKey) => ({
    value: values[key],
    onChange: (value: string) => onChange({ ...values, [key]: value }),
    hidden: !can.has(key),
  })

  function addressError() {
    const value = values.address.trim()
    if (!isIpv6 && !(isBridge && value.includes(':'))) return ipv4Error(value, { range: true, negate: true })
    if (value && !isIpv6Match(value.replace(/^!/, ''), true)) return 'Enter an address, a range or a prefix like 2001:db8::/32.'
  }

  /** Whether the mask is for an IPv6 address, if that is clear. */
  const maskFamily = isBridge
    ? values.address.trim() && (values.address.includes(':') ? 'IPv6' : 'IPv4')
    : isIpv6
      ? 'IPv6'
      : 'IPv4'

  // VyOS accepts only one of these for each side. In a policy route, an
  // address and a group can be combined, and in a bridge rule all of them.
  const addresses = (
    ['address', 'fqdn', 'addressGroup', 'networkGroup', 'domainGroup', 'remoteGroup', 'countries', 'asNumbers'] as const
  ).filter((key) => !isBridge && (!can.isPolicy || key.endsWith('Group')))
  const groupError = (key: (typeof addresses)[number]) =>
    addresses.includes(key) &&
    isSet(key) &&
    addresses.slice(0, addresses.indexOf(key)).some(isSet) &&
    "Can't be combined with another address or group."
  const ignored = (['domainGroup', 'remoteGroup'] as const).filter(isSet)

  return (
    <OptionalFieldset legend={legend} empty={!(Object.keys(values) as (keyof MatchFormValues)[]).some(isSet)}>
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Address"
            placeholder="any"
            {...field('address')}
            error={addressError()}
            hint={`${isBridge ? 'An IPv4 or IPv6 address' : 'An address'}, a range like ${isIpv6 ? '2001:db8::1-2001:db8::9' : '192.0.2.1-192.0.2.9'} or a prefix like ${isIpv6 || isBridge ? '2001:db8::/32' : '192.0.2.0/24'}. With ! in front, everything but that.`}
          />
          <TextField
            label="Port"
            placeholder="any"
            {...field('port')}
            error={portListError(values.port)}
            hint="For example 443, http or 80,8000-8010. With ! in front, everything but those."
          />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs" verticalSpacing="xs">
          <FirewallGroupField
            type={isIpv6 ? 'ipv6-address-group' : 'address-group'}
            {...(isBridge && { label: 'IPv4 address group' })}
            {...field('addressGroup')}
            error={groupError('addressGroup')}
          />
          <FirewallGroupField
            type={isIpv6 ? 'ipv6-network-group' : 'network-group'}
            {...(isBridge && { label: 'IPv4 network group' })}
            {...field('networkGroup')}
            error={groupError('networkGroup')}
          />
          {isBridge && (
            <>
              <FirewallGroupField
                type="ipv6-address-group"
                label="IPv6 address group"
                {...field('ipv6AddressGroup')}
              />
              <FirewallGroupField
                type="ipv6-network-group"
                label="IPv6 network group"
                {...field('ipv6NetworkGroup')}
              />
            </>
          )}
          {can.has('fqdn') && (
            <TextField
              label="Domain name"
              placeholder="none"
              {...field('fqdn')}
              error={domainError(values.fqdn) ?? groupError('fqdn')}
              hint={`VyOS looks up its addresses after each firewall commit and then every 5 minutes, see Global Options. The rule matches nothing until it finds any.${
                rejectsRawFqdn && can.isRaw && can.has('inboundInterface') ? ' This version of VyOS rejects it in this ruleset.' : ''
              }`}
            />
          )}
          {can.has('domainGroup') && (
            <FirewallGroupField type="domain-group" {...field('domainGroup')} error={groupError('domainGroup')} />
          )}
          {can.has('remoteGroup') && (
            <FirewallGroupField
              type="remote-group"
              {...field('remoteGroup')}
              error={groupError('remoteGroup')}
              hint="A list of addresses that VyOS loads from a web server, from Firewall > Groups."
            />
          )}
          {can.has('dynamicGroup') && (
            <FirewallGroupField
              type={isIpv6 ? 'dynamic-ipv6-address-group' : 'dynamic-address-group'}
              {...field('dynamicGroup')}
              hint="Addresses that other rules have added, from Firewall > Groups. Together with another condition, both have to match."
            />
          )}
          <FirewallGroupField
            type="port-group"
            {...field('portGroup')}
            error={!can.isPolicy && values.portGroup.trim() && values.port.trim() && "Can't be combined with a port."}
          />
        </SimpleGrid>
        {isSet('dynamicGroup') && ignored.length > 0 && (
          <Alert color="yellow" py="xs">
            Next to a dynamic group, VyOS ignores the {ignored[0] === 'domainGroup' ? 'domain' : 'remote'} group. Use two
            rules.
          </Alert>
        )}
        {can.has('countries') && (
          <GeoipFields
            values={values}
            hasAsNumbers={can.has('asNumbers')}
            onChange={(changes) => onChange({ ...values, ...changes })}
            error={groupError(values.countries.length > 0 ? 'countries' : 'asNumbers')}
            blocks={blocks}
            guardsRouter={guardsRouter}
          />
        )}
        <OptionalFieldset
          legend={hasMac ? `MAC address${can.has('macAddressMask') || can.has('addressMask') ? ' and masks' : ''}` : 'Address mask'}
          empty={!values.macAddress && !values.macAddressMask && !values.macGroup && !values.addressMask}
        >
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs" verticalSpacing="xs">
            {hasMac && (!can.isPolicy || legend === 'Source') && (
              <TextField
                label="MAC address"
                placeholder="any"
                {...field('macAddress')}
                error={
                  values.macAddress.trim() &&
                  !isMacAddress(values.macAddress.trim().replace(/^!/, '')) &&
                  'Enter an address like 00:11:22:33:44:55.'
                }
                hint={`${isBridge ? '' : 'Only known for devices in a network of the router. '}With ! in front, everything but that.`}
              />
            )}
            {hasMac && <FirewallGroupField type="mac-group" {...field('macGroup')} />}
            {hasMac && can.has('macAddressMask') && (
              <TextField
                label="MAC address mask"
                placeholder="ff:ff:ff:ff:ff:ff"
                {...field('macAddressMask')}
                error={
                  macError(values.macAddressMask) ??
                  (values.macAddressMask.trim() && !values.macAddress.trim() && 'Needs a MAC address.')
                }
                hint="Which part of the MAC address has to match: ff:ff:ff:00:00:00 for all devices of a manufacturer."
              />
            )}
            {can.has('addressMask') && (
              <TextField
                label="Address mask"
                placeholder={isIpv6 ? '::ffff:ffff:ffff:ffff' : '0.0.0.255'}
                {...field('addressMask')}
                error={ipAddressError(values.addressMask, maskFamily || undefined)}
                hint={`Which part of the address or of the address group has to match: ${isIpv6 ? '::ffff:ffff:ffff:ffff for the same device with any prefix' : '0.0.0.255 with the address 0.0.0.11 for the .11 of every network'}.`}
              />
            )}
          </SimpleGrid>
        </OptionalFieldset>
      </Stack>
    </OptionalFieldset>
  )
}

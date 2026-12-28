import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useRulesetNames } from '../../hooks/useRulesetNames'
import { descriptionError, domainError, ipAddressError, ipv4Error, macError, portListError } from '../../lib/fieldChecks'
import { isIpv6Match, isMacAddress } from '../../lib/firewallGroupForm'
import { rulePath, type RulesetRef } from '../../lib/firewallParse'
import {
  blankRuleFormValues,
  GRE_KEY_PATH,
  ruleAbilities,
  ruleFormToOps,
  ruleToFormValues,
  usesGre,
  type RuleFormValues,
} from '../../lib/firewallRuleForm'
import { FAMILY_LABELS, type FirewallFamily, type FirewallRule, type MatchFormValues } from '../../lib/firewallTypes'
import { get, type Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { hasOtherConditions } from '../../lib/ruleSummary'
import { queueChanges } from '../../store/pendingChanges'
import FirewallGroupField from '../FirewallGroupField'
import FormDrawer from '../FormDrawer'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import {
  ActionFields,
  ChangeFields,
  ConnectionFields,
  GreFields,
  IcmpTcpFields,
  LimitFields,
  OtherMatchFields,
  PacketFields,
  RuleStateFields,
} from './RuleFields'

const ACTIONS = ['accept', 'drop', 'reject', 'continue', 'jump', 'queue', 'return']

const PROTOCOLS = {
  ipv4: ['all', 'tcp', 'udp', 'tcp_udp', 'icmp', 'gre', 'esp', 'ah'],
  ipv6: ['all', 'tcp', 'udp', 'tcp_udp', 'ipv6-icmp', 'gre', 'esp', 'ah'],
}
// VyOS turns the numbers of tcp and udp into their names.
const PROTOCOLS_WITH_PORTS = ['tcp', 'udp', 'tcp_udp', '6', '17']
const TCP = ['tcp', '6']
const GRE = ['gre', '47']

interface RuleFormProps {
  rulesetRef: RulesetRef
  /** undefined = creating a new rule. */
  rule?: FirewallRule
  /** All rules of the ruleset. */
  rules: Queued<FirewallRule>[]
  /** Whether the ruleset sees traffic of the router itself. */
  guardsRouter: boolean
  onClose: () => void
}

/** The drawer to add or edit a firewall rule. */
export default function RuleForm({ rulesetRef, rule, rules, guardsRouter, onClose }: RuleFormProps) {
  const [ruleNumber, setRuleNumber] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState(rule ? ruleToFormValues(rule) : blankRuleFormValues())
  const jumpTargets = useRulesetNames(rulesetRef.family).filter(
    (name) => rulesetRef.kind === 'base' || name !== rulesetRef.id,
  )

  const { family } = rulesetRef
  const number = ruleNumber.trim()
  const name = `${FAMILY_LABELS[family]} ruleset ${rulesetRef.id} rule ${number}`
  const path = rulePath(rulesetRef, number)
  const ops = ruleFormToOps(path, family, rule?.raw, values)
  const can = ruleAbilities(rulesetRef)
  const hasGreKey = get(rule?.raw, GRE_KEY_PATH) !== undefined
  const needsGre = usesGre(values, hasGreKey)
  const { source, destination } = values
  const usesPorts = [source.port, source.portGroup, destination.port, destination.portGroup].some((port) => port.trim())

  const change = (changes: Partial<RuleFormValues>) => setValues((v) => ({ ...v, ...changes }))
  const fields = { family, can, values, onChange: change }
  const update = <K extends keyof RuleFormValues>(key: K, value: RuleFormValues[K]) => change({ [key]: value })

  function protocolError() {
    const protocol = values.protocol.trim()
    const icmp = family === 'ipv6' ? 'ipv6-icmp' : 'icmp'
    const matchesIcmp = values.icmpTypeName.trim() || values.icmpType.trim() || values.icmpCode.trim()
    const acceptsIcmp = ['', 'all', icmp, ...(family === 'ipv6' ? ['icmpv6', '58'] : ['1'])].includes(protocol)

    if (family === 'ipv6' && protocol === 'icmp') return 'Use ipv6-icmp for IPv6.'
    if (family === 'ipv4' && protocol === 'ipv6-icmp') return 'Use icmp for IPv4.'
    if (values.action === 'synproxy' && !TCP.includes(protocol)) return 'synproxy needs tcp.'
    if (values.tcpFlags.length + values.tcpFlagsUnset.length > 0 && !TCP.includes(protocol)) return 'TCP flags need tcp.'
    if (matchesIcmp && !acceptsIcmp && !protocol.startsWith('!')) return `An ICMP type or code needs ${icmp}.`
    if (needsGre && !GRE.includes(protocol)) return 'The GRE conditions need gre.'
    if (usesPorts && !PROTOCOLS_WITH_PORTS.includes(protocol)) return 'Ports need tcp, udp or tcp_udp.'
  }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, { kind: rule ? 'changed' : 'new', text: `${name}${description && `: ${description}`}` })
  }

  return (
    <FormDrawer
      title={rule ? `Edit rule ${number}` : 'Add rule'}
      dirty={ops.length > 0}
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {guardsRouter && (
            <Alert color="yellow" py="xs">
              This rule can decide whether you reach the router, including this app. Use Safe apply for the commit.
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
                  disabled={!!rule}
                  value={ruleNumber}
                  onChange={setRuleNumber}
                  error={!rule && ruleNumberError(ruleNumber, rules)}
                  hint={rule ? undefined : 'Rules are checked from the lowest to the highest number.'}
                />
                <SelectField
                  label="Action"
                  required
                  options={[...ACTIONS, ...can.actions]}
                  empty="Choose one"
                  value={values.action}
                  onChange={(value) => update('action', value)}
                  error={submitted && !values.action && 'Choose an action.'}
                  hint={`drop discards silently, reject also tells the sender. continue goes on with the next rule, jump with another ruleset, and return goes back from there. queue hands the packet to a program on the router.${can.actions.includes('synproxy') ? ' synproxy protects servers against floods of TCP connections.' : ''}`}
                />
                <SuggestField
                  label="Protocol"
                  placeholder="all"
                  suggestions={PROTOCOLS[family]}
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
                  error={submitted && !values.jumpTarget.trim() && 'Enter a ruleset.'}
                  hint={`The custom ${FAMILY_LABELS[family]} ruleset that checks matching traffic further.`}
                />
              )}
              <ActionFields {...fields} submitted={submitted} />
            </Stack>
          </Fieldset>

          <ConnectionFields {...fields} />
          <MatchFields
            legend="Source"
            family={family}
            values={source}
            onChange={(match) => update('source', match)}
          />
          <MatchFields
            legend="Destination"
            family={family}
            values={destination}
            onChange={(match) => update('destination', match)}
          />

          <LimitFields {...fields} />
          <IcmpTcpFields {...fields} />
          {(needsGre || GRE.includes(values.protocol.trim())) && (
            <GreFields {...fields} hasKey={hasGreKey} keyPath={[...path, ...GRE_KEY_PATH]} />
          )}
          <PacketFields {...fields} />
          <OtherMatchFields {...fields} submitted={submitted} />
          {can.changesPackets && <ChangeFields {...fields} />}
          <RuleStateFields {...fields} />
        </Stack>
      )}
    </FormDrawer>
  )
}

interface MatchFieldsProps {
  legend: string
  family: FirewallFamily
  values: MatchFormValues
  onChange: (values: MatchFormValues) => void
}

function MatchFields({ legend, family, values, onChange }: MatchFieldsProps) {
  const isIpv6 = family === 'ipv6'
  const field = (key: keyof MatchFormValues) => ({
    value: values[key],
    onChange: (value: string) => onChange({ ...values, [key]: value }),
  })

  function addressError() {
    const value = values.address.trim()
    if (!isIpv6) return ipv4Error(value, { range: true, negate: true })
    if (value && !isIpv6Match(value.replace(/^!/, ''), true)) return 'Enter an address, a range or a prefix like 2001:db8::/32.'
  }

  // VyOS accepts only one of these for each side.
  const addresses = ['address', 'fqdn', 'addressGroup', 'networkGroup', 'domainGroup'] as const
  const groupError = (key: (typeof addresses)[number]) =>
    values[key].trim() &&
    addresses.slice(0, addresses.indexOf(key)).some((other) => values[other].trim()) &&
    "Can't be combined with another address or group."

  return (
    <OptionalFieldset legend={legend} empty={Object.values(values).every((value) => value === '')}>
      <Stack gap="xs">
        <SimpleGrid cols={2} spacing="xs">
          <TextField
            label="Address"
            placeholder="any"
            {...field('address')}
            error={addressError()}
            hint={`An address, a range like ${isIpv6 ? '2001:db8::1-2001:db8::9' : '192.0.2.1-192.0.2.9'} or a prefix like ${isIpv6 ? '2001:db8::/32' : '192.0.2.0/24'}. With ! in front, everything but that.`}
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
            {...field('addressGroup')}
            error={groupError('addressGroup')}
          />
          <FirewallGroupField
            type={isIpv6 ? 'ipv6-network-group' : 'network-group'}
            {...field('networkGroup')}
            error={groupError('networkGroup')}
          />
          <TextField
            label="Domain name"
            placeholder="none"
            {...field('fqdn')}
            error={domainError(values.fqdn) ?? groupError('fqdn')}
            hint="VyOS looks up its addresses after each firewall commit and then every 5 minutes. The rule matches nothing until it finds any."
          />
          <FirewallGroupField type="domain-group" {...field('domainGroup')} error={groupError('domainGroup')} />
          <FirewallGroupField
            type="port-group"
            {...field('portGroup')}
            error={values.portGroup.trim() && values.port.trim() && "Can't be combined with a port."}
          />
        </SimpleGrid>
        <OptionalFieldset
          legend="MAC address and masks"
          empty={!values.macAddress && !values.macAddressMask && !values.macGroup && !values.addressMask}
        >
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs" verticalSpacing="xs">
            <TextField
              label="MAC address"
              placeholder="any"
              {...field('macAddress')}
              error={
                values.macAddress.trim() &&
                !isMacAddress(values.macAddress.trim().replace(/^!/, '')) &&
                'Enter an address like 00:11:22:33:44:55.'
              }
              hint="Only known for devices in a network of the router. With ! in front, everything but that."
            />
            <FirewallGroupField type="mac-group" {...field('macGroup')} />
            <TextField
              label="MAC address mask"
              placeholder="ff:ff:ff:ff:ff:ff"
              {...field('macAddressMask')}
              error={
                macError(values.macAddressMask) ??
                (values.macAddressMask.trim() && !values.macAddress.trim() && 'Needs a MAC address.')
              }
              hint="Which part of the MAC address has to match: ff:ff:ff:00:00:00 for all devices of a manufacturer. VyOS 2025.11 does not have this yet."
            />
            <TextField
              label="Address mask"
              placeholder={isIpv6 ? '::ffff:ffff:ffff:ffff' : '0.0.0.255'}
              {...field('addressMask')}
              error={ipAddressError(values.addressMask, isIpv6 ? 'IPv6' : 'IPv4')}
              hint={`Which part of the address or of the address group has to match: ${isIpv6 ? '::ffff:ffff:ffff:ffff for the same device with any prefix' : '0.0.0.255 with the address 0.0.0.11 for the .11 of every network'}.`}
            />
          </SimpleGrid>
        </OptionalFieldset>
      </Stack>
    </OptionalFieldset>
  )
}

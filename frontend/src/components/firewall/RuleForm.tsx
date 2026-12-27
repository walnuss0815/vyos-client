import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useRulesetNames } from '../../hooks/useRulesetNames'
import { descriptionError, ipv4Error, portListError } from '../../lib/fieldChecks'
import { isIpv6Match, isMacAddress } from '../../lib/firewallGroupForm'
import { RULE_ACTIONS, type RulesetRef } from '../../lib/firewallParse'
import {
  blankRuleFormValues,
  ruleFormToOps,
  ruleToFormValues,
  type MatchFormValues,
  type RuleFormValues,
} from '../../lib/firewallRuleForm'
import { guardsRouter } from '../../lib/firewallRulesetForm'
import { FAMILY_LABELS, type FirewallFamily, type FirewallRule } from '../../lib/firewallTypes'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { hasOtherConditions } from '../../lib/ruleSummary'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import FirewallGroupField from '../FirewallGroupField'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const PROTOCOLS = {
  ipv4: ['all', 'tcp', 'udp', 'tcp_udp', 'icmp', 'gre', 'esp', 'ah'],
  ipv6: ['all', 'tcp', 'udp', 'tcp_udp', 'ipv6-icmp', 'gre', 'esp', 'ah'],
}
// VyOS turns the numbers of tcp and udp into their names.
const PROTOCOLS_WITH_PORTS = ['tcp', 'udp', 'tcp_udp', '6', '17']

const ICMP_TYPES = {
  ipv4: ['echo-request', 'echo-reply', 'destination-unreachable', 'time-exceeded', 'parameter-problem', 'redirect'],
  ipv6: [
    'echo-request',
    'echo-reply',
    'destination-unreachable',
    'packet-too-big',
    'time-exceeded',
    'parameter-problem',
    'nd-router-solicit',
    'nd-router-advert',
    'nd-neighbor-solicit',
    'nd-neighbor-advert',
  ],
}

interface RuleFormProps {
  rulesetRef: RulesetRef
  /** undefined = creating a new rule. */
  rule?: FirewallRule
  /** All rules of the ruleset. */
  rules: Queued<FirewallRule>[]
  onClose: () => void
}

/** The drawer to add or edit a firewall rule. */
export default function RuleForm({ rulesetRef, rule, rules, onClose }: RuleFormProps) {
  const [ruleNumber, setRuleNumber] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState(rule ? ruleToFormValues(rule) : blankRuleFormValues())
  const jumpTargets = useRulesetNames(rulesetRef.family).filter(
    (name) => rulesetRef.kind === 'base' || name !== rulesetRef.id,
  )

  const { family } = rulesetRef
  const number = ruleNumber.trim()
  const name = `${FAMILY_LABELS[family]} ruleset ${rulesetRef.id} rule ${number}`
  const ops = ruleFormToOps(rulesetRef, number, rule, values)
  const { source, destination } = values
  const usesPorts = [source.port, source.portGroup, destination.port, destination.portGroup].some((port) => port.trim())

  function update<K extends keyof RuleFormValues>(key: K, value: RuleFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }))
  }

  function protocolError() {
    const protocol = values.protocol.trim()
    if (family === 'ipv6' && protocol === 'icmp') return 'Use ipv6-icmp for IPv6.'
    if (family === 'ipv4' && protocol === 'ipv6-icmp') return 'Use icmp for IPv4.'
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
          {guardsRouter(rulesetRef) && (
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
                  options={RULE_ACTIONS}
                  empty="Choose one"
                  value={values.action}
                  onChange={(value) => update('action', value)}
                  error={submitted && !values.action && 'Choose an action.'}
                  hint="drop discards silently, reject also tells the sender. continue goes on with the next rule, jump with another ruleset, and return goes back from there. queue hands the packet to a program. synproxy protects against SYN floods and also needs its TCP options, which you set in the Config Tree."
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
            </Stack>
          </Fieldset>

          <MatchFields
            legend="Source"
            family={family}
            withMac
            values={source}
            onChange={(match) => update('source', match)}
          />
          <MatchFields
            legend="Destination"
            family={family}
            values={destination}
            onChange={(match) => update('destination', match)}
          />

          <OptionalFieldset
            legend="Interfaces and ICMP"
            empty={!values.inboundInterface && !values.outboundInterface && !values.icmpTypeName}
          >
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs" verticalSpacing="xs">
              {/* VyOS has no outbound interface for input, and no inbound one for output. */}
              {(rulesetRef.id !== 'output' || rulesetRef.kind !== 'base' || values.inboundInterface) && (
                <InterfaceField
                  label="Inbound interface"
                  placeholder="any"
                  value={values.inboundInterface}
                  onChange={(value) => update('inboundInterface', value)}
                  hint="eth* matches all names that start with eth, and !eth0 all but eth0."
                />
              )}
              {(rulesetRef.id !== 'input' || rulesetRef.kind !== 'base' || values.outboundInterface) && (
                <InterfaceField
                  label="Outbound interface"
                  placeholder="any"
                  value={values.outboundInterface}
                  onChange={(value) => update('outboundInterface', value)}
                />
              )}
              <SuggestField
                label={family === 'ipv6' ? 'ICMPv6 type' : 'ICMP type'}
                placeholder="any"
                suggestions={ICMP_TYPES[family]}
                value={values.icmpTypeName}
                onChange={(value) => update('icmpTypeName', value)}
                hint="Matches only this kind of ICMP message, such as echo-request for a ping."
              />
            </SimpleGrid>
          </OptionalFieldset>

          <Fieldset legend="Options">
            <Stack gap="xs">
              <CheckField
                label="Log matches"
                value={values.log}
                onChange={(value) => update('log', value)}
                hint="Writes a line to the firewall log for each matching packet, which can be a lot."
              />
              <CheckField
                label="Disable this rule"
                value={values.disabled}
                onChange={(value) => update('disabled', value)}
              />
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

interface MatchFieldsProps {
  legend: string
  family: FirewallFamily
  withMac?: boolean
  values: MatchFormValues
  onChange: (values: MatchFormValues) => void
}

function MatchFields({ legend, family, withMac, values, onChange }: MatchFieldsProps) {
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
  const addresses = ['address', 'addressGroup', 'networkGroup', 'domainGroup'] as const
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
          <FirewallGroupField type="domain-group" {...field('domainGroup')} error={groupError('domainGroup')} />
          <FirewallGroupField
            type="port-group"
            {...field('portGroup')}
            error={values.portGroup.trim() && values.port.trim() && "Can't be combined with a port."}
          />
          {withMac && (
            <>
              <TextField
                label="MAC address"
                placeholder="any"
                {...field('macAddress')}
                error={
                  values.macAddress.trim() &&
                  !isMacAddress(values.macAddress.trim().replace(/^!/, '')) &&
                  'Enter an address like 00:11:22:33:44:55.'
                }
              />
              <FirewallGroupField type="mac-group" {...field('macGroup')} />
            </>
          )}
        </SimpleGrid>
      </Stack>
    </OptionalFieldset>
  )
}

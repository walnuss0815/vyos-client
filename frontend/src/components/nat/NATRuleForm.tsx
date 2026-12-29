import { Checkbox, Fieldset, Group, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { descriptionError, ipv4Error, ipv6Error, portError, portListError, prefixError } from '../../lib/fieldChecks'
import { nat66Warnings } from '../../lib/nat66Warnings'
import { natAddressLeaf, natKind } from '../../lib/natParse'
import {
  blankRuleFormValues,
  ruleFormToOps,
  ruleToFormValues,
  type NATMatchFormValues,
  type NATRuleFormValues,
} from '../../lib/natRuleForm'
import type { NATRule, NATRuleKind } from '../../lib/natTypes'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import FirewallGroupField from '../FirewallGroupField'
import FormDrawer from '../FormDrawer'
import InfoTooltip from '../InfoTooltip'
import InterfaceField from '../InterfaceField'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const PROTOCOLS = ['all', 'tcp', 'udp', 'tcp_udp', 'icmp', 'gre', 'esp', 'ah']
const PROTOCOLS_WITH_PORTS = ['tcp', 'udp', 'tcp_udp']
const IPV6_PROTOCOLS = ['all', 'tcp', 'udp', 'tcp_udp', 'ipv6-icmp', 'sctp', 'gre', 'esp', 'ah']
const IPV6_PROTOCOLS_WITH_PORTS = [...PROTOCOLS_WITH_PORTS, 'sctp', 'dccp', 'udplite']



interface NATRuleFormProps {
  kind: NATRuleKind
  /** undefined = creating a new rule. */
  rule?: NATRule
  /** All rules of the list. */
  rules: Queued<NATRule>[]
  onClose: () => void
}

/** The drawer to add or edit a source or destination NAT rule. */
export default function NATRuleForm({ kind, rule, rules, onClose }: NATRuleFormProps) {
  const [ruleNumber, setRuleNumber] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState(rule ? ruleToFormValues(rule) : blankRuleFormValues())

  const number = ruleNumber.trim()
  const { isIpv6, side, name } = natKind(kind)
  const isSource = side === 'source'
  const ops = ruleFormToOps(kind, number, rule, values)
  const warnings = isIpv6 ? nat66Warnings(kind, values, window.location) : []

  const { source, destination, translationAddress, translationPort, redirectPort } = values
  const usesPorts = [
    source.port,
    source.portGroup,
    destination.port,
    destination.portGroup,
    translationPort,
    redirectPort,
  ].some((port) => port.trim())
  const isTranslated =
    translationAddress.trim() || translationPort.trim() || redirectPort.trim() || rule?.otherTranslation

  function update<K extends keyof NATRuleFormValues>(key: K, value: NATRuleFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }))
  }

  function protocolError() {
    const withPorts = isIpv6 ? IPV6_PROTOCOLS_WITH_PORTS : PROTOCOLS_WITH_PORTS
    if (usesPorts && !withPorts.includes(values.protocol.trim())) return 'Ports need tcp, udp or tcp_udp.'
  }

  function translationError(submitted: boolean) {
    if (isIpv6) {
      if (submitted && isSource && !translationAddress.trim() && !values.exclude) {
        return 'Enter an address, a prefix or masquerade.'
      }
      if (submitted && !isSource && !rule && !isTranslated && !values.exclude) return 'Enter an address or a port.'
      return isSource && translationAddress.trim() === 'masquerade' ? undefined : ipv6Error(translationAddress)
    }
    if (submitted && !isTranslated && !values.exclude) return 'Enter an address or a port.'
    if (isSource && translationAddress.trim() === 'masquerade') return
    return ipv4Error(translationAddress, { range: true })
  }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: rule ? 'changed' : 'new',
      text: `${name} ${number}${description && `: ${description}`}`,
    })
  }

  return (
    <FormDrawer
      title={rule ? `Edit ${name} ${number}` : `Add ${name}`}
      dirty={ops.length > 0}
      warning={warnings.length > 0 && warnings.map((warning) => <div key={warning}>{warning}</div>)}
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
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
                  hint={rule ? undefined : 'Rules are checked from the lowest to the highest number. The first match wins.'}
                />
                <InterfaceField
                  label={isSource ? 'Outbound interface' : 'Inbound interface'}
                  placeholder="any"
                  value={values.interfaceName}
                  onChange={(value) => update('interfaceName', value)}
                  hint={`Matches traffic ${isSource ? 'leaving' : 'entering'} the router here. eth* matches all names that start with eth, and !eth0 all but eth0.`}
                />
                <SuggestField
                  label="Protocol"
                  placeholder="all"
                  suggestions={isIpv6 ? IPV6_PROTOCOLS : PROTOCOLS}
                  value={values.protocol}
                  onChange={(value) => update('protocol', value)}
                  error={protocolError()}
                />
              </SimpleGrid>
            </Stack>
          </Fieldset>

          <MatchFields
            legend="Source"
            kind={kind}
            values={source}
            onChange={(match) => update('source', match)}
          />
          <MatchFields
            legend="Destination"
            kind={kind}
            values={destination}
            onChange={(match) => update('destination', match)}
          />

          <Fieldset legend="Translation">
            <Stack gap="xs">
              <SimpleGrid cols={2} spacing="xs">
                <SuggestField
                  label="Translation address"
                  placeholder="unchanged"
                  suggestions={isSource ? ['masquerade'] : []}
                  value={translationAddress}
                  onChange={(value) => update('translationAddress', value)}
                  error={translationError(submitted)}
                  hint={
                    isIpv6
                      ? NAT66_HINTS[side]
                      : isSource
                        ? 'The new sender of matching traffic. Use masquerade for the current address of the outbound interface, for example with DHCP.'
                        : 'The internal address that matching traffic is forwarded to.'
                  }
                />
                <TextField
                  label="Translation port"
                  placeholder="unchanged"
                  value={translationPort}
                  onChange={(value) => update('translationPort', value)}
                  error={portError(translationPort)}
                />
              </SimpleGrid>
              {!isSource && !isIpv6 && (
                <TextField
                  label="Redirect to router port"
                  placeholder="no redirect"
                  value={redirectPort}
                  onChange={(value) => update('redirectPort', value)}
                  error={portError(redirectPort)}
                  hint="Sends matching traffic to this port on the router itself. A translation address or port is ignored then."
                />
              )}
            </Stack>
          </Fieldset>

          <Fieldset legend="Options">
            <Stack gap="xs">
              <Checkbox label="Log matches" checked={values.log} onChange={(e) => update('log', e.target.checked)} />
              <Group gap={4}>
                <Checkbox
                  label="Exclude from NAT"
                  checked={values.exclude}
                  onChange={(e) => update('exclude', e.target.checked)}
                />
                <InfoTooltip text="Matching traffic is not translated, even if a later rule would do it." />
              </Group>
              <Checkbox
                label="Disable this rule"
                checked={values.disabled}
                onChange={(e) => update('disabled', e.target.checked)}
              />
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

const NAT66_HINTS = {
  source:
    'The new sender. With masquerade, all devices share the current address of the outbound interface. With a prefix like 2001:db8:1::/64, only the start of the address changes, so each device keeps one of its own.',
  destination:
    'The internal address that matching traffic is forwarded to. With a prefix like fd00:1::/64, only the start of the address changes, so one rule covers a whole network.',
}

interface MatchFieldsProps {
  legend: 'Source' | 'Destination'
  kind: NATRuleKind
  values: NATMatchFormValues
  onChange: (values: NATMatchFormValues) => void
}

function MatchFields({ legend, kind, values, onChange }: MatchFieldsProps) {
  const field = (key: keyof NATMatchFormValues) => ({
    value: values[key],
    onChange: (value: string) => onChange({ ...values, [key]: value }),
  })

  return (
    <OptionalFieldset legend={legend} empty={Object.values(values).every((value) => value === '')}>
      <Stack gap="xs">
        <SimpleGrid cols={2} spacing="xs">
          {natKind(kind).isIpv6 ? (
            <Ipv6MatchField legend={legend} kind={kind} {...field('address')} />
          ) : (
            <TextField
              label="Address"
              placeholder="any"
              {...field('address')}
              error={ipv4Error(values.address, { range: true, negate: true })}
              hint="An address, a range like 192.0.2.1-192.0.2.9 or a prefix like 192.0.2.0/24. With ! in front, everything but that."
            />
          )}
          <TextField
            label="Port"
            placeholder="any"
            {...field('port')}
            error={portListError(values.port)}
            hint="For example 443, http or 80,8000-8010. With ! in front, everything but those."
          />
        </SimpleGrid>
        {natKind(kind).isIpv6 ? (
          <Ipv6GroupFields legend={legend} values={values} field={field} />
        ) : (
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs" verticalSpacing="xs">
            <FirewallGroupField
              type="address-group"
              {...field('addressGroup')}
              error={values.addressGroup && values.address && "Can't be combined with an address."}
            />
            <FirewallGroupField
              type="network-group"
              {...field('networkGroup')}
              error={
                values.networkGroup &&
                (values.address || values.addressGroup) &&
                "Can't be combined with an address or address group."
              }
            />
            <FirewallGroupField type="port-group" {...field('portGroup')} />
          </SimpleGrid>
        )}
      </Stack>
    </OptionalFieldset>
  )
}

interface Ipv6MatchFieldProps {
  legend: 'Source' | 'Destination'
  kind: NATRuleKind
  value: string
  onChange: (value: string) => void
}

function Ipv6MatchField({ legend, kind, ...field }: Ipv6MatchFieldProps) {
  const onlyPrefix = natAddressLeaf(kind) === 'prefix'
  // VyOS offers it here too, but rejects it at the commit.
  const canNegate = !onlyPrefix || legend === 'Destination'
  const value = canNegate ? field.value.trim().replace(/^!/, '') : field.value
  const examples = onlyPrefix ? 'A prefix like 2001:db8::/64' : 'An address or a prefix like 2001:db8::/64'

  return (
    <TextField
      label={onlyPrefix ? 'Prefix' : 'Address'}
      placeholder="any"
      {...field}
      error={onlyPrefix ? prefixError(value, true) : ipv6Error(value)}
      hint={`${examples}.${canNegate ? ' With ! in front, everything but that.' : ''}`}
    />
  )
}

interface Ipv6GroupFieldsProps {
  legend: 'Source' | 'Destination'
  values: NATMatchFormValues
  field: (key: keyof NATMatchFormValues) => { value: string; onChange: (value: string) => void }
}

function Ipv6GroupFields({ legend, values, field }: Ipv6GroupFieldsProps) {
  const { addressGroup, networkGroup, domainGroup } = values
  const older = legend === 'Source' && {
    hint: "A group from Firewall > Groups. Older versions of VyOS don't have this option for the source.",
  }
  const only = 'Only one of address, network and domain group is possible.'

  return (
    <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs" verticalSpacing="xs">
      <FirewallGroupField type="ipv6-address-group" {...field('addressGroup')} {...older} />
      <FirewallGroupField
        type="ipv6-network-group"
        {...field('networkGroup')}
        {...older}
        error={networkGroup && addressGroup && only}
      />
      <FirewallGroupField
        type="domain-group"
        {...field('domainGroup')}
        {...older}
        error={domainGroup && (addressGroup || networkGroup) && only}
      />
      <FirewallGroupField type="port-group" {...field('portGroup')} {...older} />
      <FirewallGroupField type="mac-group" {...field('macGroup')} {...older} />
    </SimpleGrid>
  )
}

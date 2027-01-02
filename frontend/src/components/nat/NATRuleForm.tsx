import { Checkbox, Fieldset, Group, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useIsSince } from '../../hooks/useIsSince'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { descriptionError, domainError, ipv4Error, ipv6Error, portError, portListError, prefixError } from '../../lib/fieldChecks'
import { natAddressLeaf, natKind, natRulePath } from '../../lib/natParse'
import {
  blankRuleFormValues,
  ruleFormToOps,
  ruleToFormValues,
  type NATMatchFormValues,
  type NATRuleFormValues,
} from '../../lib/natRuleForm'
import type { NATRule, NATRuleKind } from '../../lib/natTypes'
import { natWarnings } from '../../lib/natWarnings'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import FirewallGroupField from '../FirewallGroupField'
import FormDrawer from '../FormDrawer'
import InfoTooltip from '../InfoTooltip'
import InterfaceField from '../InterfaceField'
import OptionalFieldset from '../OptionalFieldset'
import PacketTypeField from '../PacketTypeField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import LoadBalanceFields from './LoadBalanceFields'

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
  const warnings = natWarnings(kind, values, window.location, !useIsSince(2026, 11))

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
    translationAddress.trim() || translationPort.trim() || redirectPort.trim() || rule?.otherTranslation || values.backends.length > 0

  function update<K extends keyof NATRuleFormValues>(key: K, value: NATRuleFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }))
  }

  function protocolError() {
    const withPorts = isIpv6 ? IPV6_PROTOCOLS_WITH_PORTS : PROTOCOLS_WITH_PORTS
    const protocol = values.protocol.trim()
    if (values.hash.some((part) => part.endsWith('-port')) && !['tcp', 'udp'].includes(protocol)) {
      return 'Load balancing by port needs tcp or udp.'
    }
    if (usesPorts && !withPorts.includes(protocol)) return 'Ports need tcp, udp or tcp_udp.'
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
      numbered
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
                  locked={!!rule}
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
          {!isIpv6 && (
            <OptionalFieldset
              legend="Interface group and packet type"
              empty={!values.interfaceGroup && !values.packetType}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs" verticalSpacing="xs">
                <FirewallGroupField
                  type="interface-group"
                  label={isSource ? 'Outbound interface group' : 'Inbound interface group'}
                  value={values.interfaceGroup}
                  onChange={(value) => update('interfaceGroup', value)}
                  error={values.interfaceName.trim() && values.interfaceGroup.trim() && "Can't be combined with an interface."}
                />
                <PacketTypeField value={values.packetType} onChange={(value) => update('packetType', value)} />
              </SimpleGrid>
            </OptionalFieldset>
          )}

          <Fieldset legend="Translation">
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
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
                        : 'The internal address that matching traffic is forwarded to. For devices in the same network as this address, the rule has to match there too, and their connections to it need a source rule with masquerade.'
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
                  hint="Sends matching traffic to this port on the router itself, for example DNS queries to any server to port 53 of the router. A translation address or port is ignored then."
                />
              )}
            </Stack>
          </Fieldset>

          {!isIpv6 && (
            <>
              <LoadBalanceFields
                side={side}
                backends={values.backends}
                hash={values.hash}
                onChange={(changes) => setValues((v) => ({ ...v, ...changes }))}
                submitted={submitted}
              />
              <OptionalFieldset
                legend="Address and port mapping"
                empty={!values.addressMapping && !values.portMapping}
              >
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs" verticalSpacing="xs">
                  <SelectField
                    label="Address mapping"
                    options={['random', 'persistent']}
                    empty="Default (random)"
                    value={values.addressMapping}
                    onChange={(value) => update('addressMapping', value)}
                    hint={
                      isSource
                        ? 'Only matters if the translation address is a range. With random, a device can get another address for each server it connects to. With persistent, it always has the same one.'
                        : 'Only matters if the translation address is a range. With persistent, a client always reaches the same address of it, whatever address it connects to.'
                    }
                  />
                  <SelectField
                    label="Port mapping"
                    options={['none', 'random']}
                    empty="Default (none)"
                    value={values.portMapping}
                    onChange={(value) => update('portMapping', value)}
                    hint={
                      isSource
                        ? 'With none, a connection keeps its source port if that is free. With random, it gets another one, which makes it harder to guess from outside.'
                        : 'Only matters if the translation port is a range: random chooses one of them for each connection.'
                    }
                  />
                </SimpleGrid>
              </OptionalFieldset>
            </>
          )}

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
  // VyOS accepts only one of these for each side.
  const addresses = ['address', 'addressGroup', 'networkGroup', 'fqdn', 'domainGroup'] as const
  const addressError = (key: (typeof addresses)[number]) =>
    values[key].trim() &&
    addresses.slice(0, addresses.indexOf(key)).some((other) => values[other].trim()) &&
    "Can't be combined with another address or group."

  return (
    <OptionalFieldset legend={legend} empty={Object.values(values).every((value) => value === '')}>
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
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
          <Ipv6GroupFields legend={legend} kind={kind} values={values} field={field} />
        ) : (
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs" verticalSpacing="xs">
            <FirewallGroupField type="address-group" {...field('addressGroup')} error={addressError('addressGroup')} />
            <FirewallGroupField type="network-group" {...field('networkGroup')} error={addressError('networkGroup')} />
            <FirewallGroupField type="port-group" {...field('portGroup')} />
          </SimpleGrid>
        )}
        {!natKind(kind).isIpv6 && (
          <OptionalFieldset
            legend="Domain names and MAC addresses"
            empty={!values.fqdn && !values.domainGroup && !values.macGroup}
          >
            <Stack gap="xs">
              <TextField
                label="Domain name"
                placeholder="none"
                {...field('fqdn')}
                error={domainError(values.fqdn) ?? addressError('fqdn')}
                hint="VyOS looks up its addresses after each NAT commit and then every 5 minutes. The rule matches nothing until it finds any."
              />
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs" verticalSpacing="xs">
                <FirewallGroupField type="domain-group" {...field('domainGroup')} error={addressError('domainGroup')} />
                <FirewallGroupField type="mac-group" {...field('macGroup')} />
              </SimpleGrid>
            </Stack>
          </OptionalFieldset>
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
  kind: NATRuleKind
  values: NATMatchFormValues
  field: (key: keyof NATMatchFormValues) => { value: string; onChange: (value: string) => void }
}

function Ipv6GroupFields({ legend, kind, values, field }: Ipv6GroupFieldsProps) {
  const { addressGroup, networkGroup, domainGroup } = values
  const { has } = useRouterOptions()
  const hidden = !has(natRulePath(kind, '*', legend.toLowerCase(), 'group'))
  const only = 'Only one of address, network and domain group is possible.'

  return (
    <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs" verticalSpacing="xs">
      <FirewallGroupField type="ipv6-address-group" {...field('addressGroup')} hidden={hidden} />
      <FirewallGroupField
        type="ipv6-network-group"
        {...field('networkGroup')}
        hidden={hidden}
        error={networkGroup && addressGroup && only}
      />
      <FirewallGroupField
        type="domain-group"
        {...field('domainGroup')}
        hidden={hidden}
        error={domainGroup && (addressGroup || networkGroup) && only}
      />
      <FirewallGroupField type="port-group" {...field('portGroup')} hidden={hidden} />
      <FirewallGroupField type="mac-group" {...field('macGroup')} hidden={hidden} />
    </SimpleGrid>
  )
}

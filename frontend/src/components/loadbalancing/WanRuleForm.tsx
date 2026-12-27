import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { descriptionError, ipv4Error, numberError, portListError } from '../../lib/fieldChecks'
import { fieldOf, missingError, type FormState } from '../../lib/formFields'
import { BLANK_WAN_RULE, wanRuleToOps, type WanMatch, type WanRule } from '../../lib/loadBalancingWanForm'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import FirewallGroupField from '../FirewallGroupField'
import FormDrawer from '../FormDrawer'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const PROTOCOLS = ['all', 'tcp', 'udp', 'tcp_udp', 'icmp', 'gre', 'esp', 'ah']
const PROTOCOLS_WITH_PORTS = ['tcp', 'udp', 'tcp_udp']

interface WanRuleFormProps {
  /** undefined = adding a new rule. */
  rule?: WanRule
  rules: Queued<WanRule>[]
  /** The names of the WAN interfaces. */
  wanInterfaces: string[]
  onClose: () => void
}

/** The drawer to add or edit a rule of WAN load balancing. */
export default function WanRuleForm({ rule, rules, wanInterfaces, onClose }: WanRuleFormProps) {
  const [initial] = useState<WanRule>(rule ?? { ...BLANK_WAN_RULE, number: nextRuleNumber(rules) })
  const [values, setValues] = useState(initial)
  const interfaceNames = useInterfaceNames()

  const number = values.number.trim()
  const ops = wanRuleToOps(rule, values)
  const update = <K extends keyof WanRule>(key: K, value: WanRule[K]) => setValues((v) => ({ ...v, [key]: value }))
  const field = fieldOf({ values, update })
  const { source, destination, interfaces, exclude } = values

  function protocolError() {
    const protocol = values.protocol.trim()
    const usesPorts = [source.port, source.portGroup, destination.port, destination.portGroup].some((port) => port.trim())
    if (usesPorts && !PROTOCOLS_WITH_PORTS.includes(protocol)) return 'Ports need tcp, udp or tcp_udp.'
    if (protocol === '!all') return 'Matches no traffic.'
  }

  function interfaceError(name: string, submitted: boolean) {
    if (!name) return submitted && 'Enter an interface.'
    if (interfaces.filter((other) => other.name.trim() === name).length > 1) return 'Already in the list.'
    return missingError(name, wanInterfaces, 'WAN interface')
  }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: rule ? 'changed' : 'new',
      text: `WAN rule ${number}${description && `: ${description}`}`,
    })
  }

  return (
    <FormDrawer
      title={rule ? `Edit WAN rule ${number}` : 'Add WAN rule'}
      dirty={rule ? ops.length > 0 : values !== initial}
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Description"
            data-autofocus
            {...field('description')}
            error={descriptionError(values.description)}
          />
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <TextField
              label="Rule number"
              inputMode="numeric"
              disabled={!!rule}
              {...field('number')}
              error={!rule && ruleNumberError(values.number, rules, 9999)}
              hint={rule ? undefined : 'Rules are checked from the lowest to the highest number. The first match wins.'}
            />
            <SuggestField
              label="Inbound interface"
              placeholder="all"
              suggestions={['any', ...interfaceNames]}
              {...field('inboundInterface')}
              hint="Where the traffic comes from, usually the LAN. any stands for all but the WAN interfaces."
            />
            <SuggestField
              label="Protocol"
              placeholder="all"
              suggestions={PROTOCOLS}
              {...field('protocol')}
              error={protocolError()}
            />
          </SimpleGrid>

          <EntriesField
            legend="WAN interfaces"
            entryName="interface"
            entries={interfaces}
            onChange={(interfaces) => update('interfaces', interfaces)}
            blank={() => ({ name: '', weight: '' })}
            error={
              submitted && interfaces.length === 0 && !exclude && 'Add an interface, or exclude the traffic below.'
            }
          >
            {(entry, change, isNew) => (
              <SimpleGrid cols={2} spacing="xs">
                <SuggestField
                  label="Interface"
                  required={isNew}
                  disabled={!isNew}
                  suggestions={wanInterfaces}
                  value={entry.name}
                  onChange={(name) => change({ name })}
                  error={interfaceError(entry.name.trim(), submitted)}
                />
                <TextField
                  label="Weight"
                  inputMode="numeric"
                  placeholder="1"
                  value={entry.weight}
                  onChange={(weight) => change({ weight })}
                  error={numberError(entry.weight, 1, 255)}
                  hint="An interface with weight 2 gets twice as many connections as one with 1. With failover, the highest weight is used first."
                />
              </SimpleGrid>
            )}
          </EntriesField>

          <Stack gap="xs">
            <CheckField
              label="Exclude from load balancing"
              {...field('exclude')}
              hint="Matching traffic uses the normal routing table, even if a later rule matches it."
            />
            {!exclude && (
              <CheckField
                label="Failover only"
                {...field('failover')}
                hint="Uses only the interface with the highest weight, and another one when it fails."
              />
            )}
            <CheckField
              label="Balance each packet"
              {...field('perPacket')}
              hint="Without this, a connection stays on one interface. With it, its packets can arrive in the wrong order, which makes connections slow or breaks them."
            />
          </Stack>

          <MatchFields legend="Source" values={source} onChange={(match) => update('source', match)} />
          <MatchFields legend="Destination" values={destination} onChange={(match) => update('destination', match)} />
          {!exclude && <LimitFields values={values} update={update} />}
        </Stack>
      )}
    </FormDrawer>
  )
}

interface MatchFieldsProps {
  legend: string
  values: WanMatch
  onChange: (values: WanMatch) => void
}

function MatchFields({ legend, values, onChange }: MatchFieldsProps) {
  const field = (key: keyof WanMatch) => ({
    value: values[key],
    onChange: (value: string) => onChange({ ...values, [key]: value }),
  })
  const others = [values.address, values.addressGroup, values.networkGroup, values.domainGroup].filter(Boolean)
  const groupError = (group: string) =>
    group && others.length > 1 && "Can't be combined with an address or another group of addresses."

  return (
    <OptionalFieldset legend={legend} empty={Object.values(values).every((value) => value === '')}>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Address"
          placeholder="any"
          {...field('address')}
          error={ipv4Error(values.address, { range: true, negate: true })}
          hint="An address, a range like 192.0.2.1-192.0.2.9 or a prefix like 192.0.2.0/24. With ! in front, everything but that."
        />
        <TextField
          label="Port"
          placeholder="any"
          {...field('port')}
          error={portListError(values.port)}
          hint="For example 443, http or 80,8000-8010. With ! in front, everything but those."
        />
        <FirewallGroupField type="address-group" {...field('addressGroup')} error={groupError(values.addressGroup)} />
        <FirewallGroupField type="network-group" {...field('networkGroup')} error={groupError(values.networkGroup)} />
        <FirewallGroupField type="domain-group" {...field('domainGroup')} error={groupError(values.domainGroup)} />
        <FirewallGroupField
          type="port-group"
          {...field('portGroup')}
          error={values.portGroup && values.port && "Can't be combined with a port."}
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}

function LimitFields({ values, update }: Pick<FormState<WanRule>, 'values' | 'update'>) {
  const field = fieldOf({ values, update })
  return (
    <Fieldset legend="Rate limit">
      <Stack gap="xs">
        <CheckField
          label="Limit the rate"
          {...field('limited')}
          hint="The rule then only matches packets up to the rate, or only those above it."
        />
        {values.limited && (
          <SimpleGrid cols={2} spacing="xs">
            <TextField
              label="Packets"
              inputMode="numeric"
              placeholder="5"
              {...field('limitRate')}
              error={numberError(values.limitRate, 0, 4294967295)}
            />
            <SelectField
              label="Per"
              options={['second', 'minute', 'hour']}
              empty="Default (second)"
              {...field('limitPeriod')}
            />
            <TextField
              label="Burst (packets)"
              inputMode="numeric"
              placeholder="5"
              {...field('limitBurst')}
              error={numberError(values.limitBurst, 0, 4294967295)}
              hint="How many packets can go over the rate for a moment."
            />
            <SelectField
              label="Matches packets"
              options={['below', 'above']}
              empty="Default (below)"
              {...field('limitThreshold')}
            />
          </SimpleGrid>
        )}
      </Stack>
    </Fieldset>
  )
}

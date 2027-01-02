import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useOps } from '../../hooks/useOps'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import { fieldOf, missingError, type FormState } from '../../lib/formFields'
import { BLANK_WAN_RULE, wanRuleToOps, type WanRule } from '../../lib/loadBalancingWanForm'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import FormDrawer from '../FormDrawer'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import TrafficMatchFields from '../TrafficMatchFields'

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
  const { ops, hasField } = useOps(
    () => wanRuleToOps(rule, values),
    (clean) => setValues((v) => clean(v, rule)),
  )
  const update = <K extends keyof WanRule>(key: K, value: WanRule[K]) => setValues((v) => ({ ...v, [key]: value }))
  const field = fieldOf({ values, update, hasField })
  const { source, destination, interfaces, exclude } = values

  function protocolError() {
    const protocol = values.protocol.trim()
    const usesPorts = [source.port, source.portGroup, destination.port, destination.portGroup].some((port) => port.trim())
    if (usesPorts && !PROTOCOLS_WITH_PORTS.includes(protocol)) return 'Ports need tcp, udp or tcp_udp.'
    if (protocol === '!all') return 'Matches no traffic.'
  }

  function interfaceError(name: string, submitted: boolean) {
    if (!name) return submitted && 'Enter an interface.'
    if (interfaces.filter((other) => other.name.trim() === name).length > 1) return 'Already in the list. Enter another one.'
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
              locked={!!rule}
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
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SuggestField
                  label="Interface"
                  required={isNew}
                  locked={!isNew}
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

          <TrafficMatchFields legend="Source" values={source} onChange={(match) => update('source', match)} />
          <TrafficMatchFields
            legend="Destination"
            values={destination}
            onChange={(match) => update('destination', match)}
          />
          {!exclude && <LimitFields values={values} update={update} hasField={hasField} />}
        </Stack>
      )}
    </FormDrawer>
  )
}

function LimitFields(form: Omit<FormState<WanRule>, 'submitted'>) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <Fieldset legend="Rate limit">
      <Stack gap="xs">
        <CheckField
          label="Limit the rate"
          {...field('limited')}
          hint="The rule then only matches packets up to the rate, or only those above it."
        />
        {values.limited && (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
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

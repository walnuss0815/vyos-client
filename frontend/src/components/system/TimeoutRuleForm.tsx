import { Group, Radio, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { BLANK_TIMEOUT_RULE, noNegationError, timeoutRuleToOps, type TimeoutRule } from '../../lib/conntrackForm'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import { FAMILY_LABELS, type FirewallFamily } from '../../lib/firewallTypes'
import { fieldOf } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import Fieldset from '../Fieldset'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import TextField from '../TextField'
import TrafficMatchFields from '../TrafficMatchFields'
import { Risk } from './OptionGroup'

const TCP_TIMEOUTS = [
  { key: 'tcpEstablished', label: 'Open', standard: '432000' },
  { key: 'tcpSynSent', label: 'First packet sent', standard: '120' },
  { key: 'tcpSynRecv', label: 'First packet answered', standard: '60' },
  { key: 'tcpFinWait', label: 'Being closed (fin-wait)', standard: '120' },
  { key: 'tcpCloseWait', label: 'Being closed (close-wait)', standard: '60' },
  { key: 'tcpLastAck', label: 'Being closed (last-ack)', standard: '30' },
  { key: 'tcpTimeWait', label: 'Closed (time-wait)', standard: '120' },
  { key: 'tcpClose', label: 'Reset', standard: '10' },
] as const
const UDP_TIMEOUTS = [
  { key: 'udpReplied', label: 'Both directions', standard: '120' },
  { key: 'udpUnreplied', label: 'Other', standard: '30' },
] as const

/** Many programs send something every five minutes to keep a connection. */
const SHORT = 300

interface TimeoutRuleFormProps {
  family: FirewallFamily
  /** undefined = adding a new rule. */
  rule?: TimeoutRule
  /** All rules of the family. */
  rules: Queued<TimeoutRule>[]
  onClose: () => void
}

/** The drawer to add or edit the timeouts of certain connections. */
export default function TimeoutRuleForm({ family, rule, rules, onClose }: TimeoutRuleFormProps) {
  const [initial] = useState<TimeoutRule>(
    rule ?? { ...BLANK_TIMEOUT_RULE, family, number: nextRuleNumber(rules), tcp: true },
  )
  const [values, setValues] = useState(initial)

  const number = values.number.trim()
  const name = `${FAMILY_LABELS[family]} timeout rule`
  const ops = timeoutRuleToOps(rule, values)
  const change = (changes: Partial<TimeoutRule>) => setValues((v) => ({ ...v, ...changes }))
  const field = fieldOf<TimeoutRule>({ values, update: (key, value) => change({ [key]: value }) })
  const open = values.tcpEstablished.trim()

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: rule ? 'changed' : 'new',
      text: `connection tracking, ${name} ${number}${description && `: ${description}`}`,
    })
  }

  return (
    <FormDrawer
      title={rule ? `Edit ${name} ${number}` : `Add ${name}`}
      dirty={rule ? ops.length > 0 : values !== initial}
      onSubmit={queue}
      onClose={onClose}
    >
      {() => (
        <Stack gap="sm">
          <TextField
            label="Description"
            data-autofocus
            {...field('description')}
            error={descriptionError(values.description)}
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Rule number"
              inputMode="numeric"
              locked={!!rule}
              {...field('number')}
              error={!rule && ruleNumberError(values.number, rules)}
              hint={rule ? undefined : 'The first rule that matches counts, from the lowest to the highest number.'}
            />
            <InterfaceField
              label="Inbound interface"
              placeholder="any"
              {...field('inboundInterface')}
              error={noNegationError(values.inboundInterface)}
              hint="Where the connection comes from. eth* matches all names that start with eth."
            />
          </SimpleGrid>
          {(['source', 'destination'] as const).map((side) => (
            <TrafficMatchFields
              key={side}
              legend={side === 'source' ? 'Source' : 'Destination'}
              family={family}
              values={values[side]}
              onChange={(match) => change({ [side]: match })}
            />
          ))}
          <Fieldset legend="Timeouts (seconds)">
            <Stack gap="xs">
              <Radio.Group
                label="Protocol"
                value={values.tcp ? 'tcp' : 'udp'}
                onChange={(protocol) => change({ tcp: protocol === 'tcp', udp: protocol === 'udp' })}
              >
                <Group gap="md" my={6}>
                  <Radio value="tcp" label="TCP" />
                  <Radio value="udp" label="UDP" />
                </Group>
              </Radio.Group>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                {(values.tcp ? TCP_TIMEOUTS : UDP_TIMEOUTS).map(({ key, label, standard }, index) => (
                  <TextField
                    key={key}
                    label={label}
                    inputMode="numeric"
                    placeholder={`Default (${standard})`}
                    {...field(key)}
                    error={numberError(values[key], 1, 21474836)}
                    hint={
                      index === 0
                        ? "If it is empty, the default of VyOS counts, not the value from Firewall > Global Options."
                        : undefined
                    }
                  />
                ))}
              </SimpleGrid>
              {values.tcp && open && Number(open) < SHORT && (
                <Risk>
                  The router forgets connections that are quiet for longer than this, and the firewall can then block
                  them, such as SSH or this app in the background.
                </Risk>
              )}
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

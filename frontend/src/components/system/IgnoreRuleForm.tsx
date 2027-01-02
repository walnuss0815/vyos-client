import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import {
  ignoreRuleToOps,
  ignoresEverything,
  noNegationError,
  readIgnoreRule,
  type IgnoreRuleValues,
} from '../../lib/conntrackForm'
import { descriptionError } from '../../lib/fieldChecks'
import { FAMILY_LABELS, type FirewallFamily, type FirewallRule } from '../../lib/firewallTypes'
import { fieldOf } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import FirewallGroupField from '../FirewallGroupField'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import TrafficMatchFields from '../TrafficMatchFields'
import { TcpFlagFields } from '../firewall/RuleFields'

interface IgnoreRuleFormProps {
  family: FirewallFamily
  /** undefined = adding a new rule. */
  rule?: FirewallRule
  /** All rules of the family. */
  rules: Queued<FirewallRule>[]
  onClose: () => void
}

/** The drawer to add or edit a rule for traffic that isn't tracked. */
export default function IgnoreRuleForm({ family, rule, rules, onClose }: IgnoreRuleFormProps) {
  const [ruleNumber, setRuleNumber] = useState(rule?.number ?? nextRuleNumber(rules))
  const [initial] = useState(() => readIgnoreRule({ family, raw: rule?.raw }))
  const [values, setValues] = useState(initial)

  const number = ruleNumber.trim()
  const name = `${FAMILY_LABELS[family]} exception`
  const ops = ignoreRuleToOps(family, number, rule?.raw, values)
  const change = (changes: Partial<IgnoreRuleValues>) => setValues((v) => ({ ...v, ...changes }))
  const field = fieldOf<IgnoreRuleValues>({ values, update: (key, value) => change({ [key]: value }) })
  const { source, destination, tcpFlags, tcpFlagsUnset } = values

  function protocolError() {
    const protocol = values.protocol.trim()
    const usesPorts = [source.port, source.portGroup, destination.port, destination.portGroup].some((port) => port.trim())
    if (protocol === 'tcp_udp') return 'Use a rule for tcp and another one for udp.'
    if (tcpFlags.length + tcpFlagsUnset.length > 0 && protocol !== 'tcp') return 'TCP flags need tcp.'
    if (usesPorts && !['tcp', 'udp'].includes(protocol)) return 'Ports need tcp or udp.'
    return noNegationError(protocol)
  }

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
      danger
      warning={
        ignoresEverything(values) &&
        'Without a condition, the router tracks nothing at all: NAT stops, rules for established connections no longer match, and you can lose access to this app.'
      }
      onSubmit={queue}
      onClose={onClose}
    >
      {() => (
        <Stack gap="sm">
          <Alert color="yellow" py="xs">
            NAT and rules for connection states don&apos;t work for this traffic, and the answers need an exception of
            their own. If your connection to this app can match, use Safe apply for the commit.
          </Alert>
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
              value={ruleNumber}
              onChange={setRuleNumber}
              error={!rule && ruleNumberError(ruleNumber, rules)}
            />
            <InterfaceField
              label="Inbound interface"
              placeholder="any"
              {...field('interfaceName')}
              error={noNegationError(values.interfaceName)}
              hint="eth* matches all names that start with eth."
            />
            <SuggestField
              label="Protocol"
              placeholder="all"
              suggestions={['tcp', 'udp', family === 'ipv6' ? 'ipv6-icmp' : 'icmp', 'gre', 'esp', 'ah']}
              {...field('protocol')}
              error={protocolError()}
            />
          </SimpleGrid>
          {(['source', 'destination'] as const).map((side) => (
            <TrafficMatchFields
              key={side}
              legend={side === 'source' ? 'Source' : 'Destination'}
              family={family}
              values={values[side]}
              onChange={(match) => change({ [side]: match })}
              portAndGroup
            />
          ))}
          <OptionalFieldset legend="TCP flags" empty={tcpFlags.length + tcpFlagsUnset.length === 0}>
            <Stack gap="xs">
              <TcpFlagFields values={values} onChange={change} />
            </Stack>
          </OptionalFieldset>
          {family === 'ipv6' && (
            <OptionalFieldset legend="MAC groups" empty={!source.macGroup && !destination.macGroup}>
              <Stack gap="xs">
                <Alert color="yellow" py="xs">
                  VyOS accepts a MAC group here, but ignores it: the rule then matches all devices.
                </Alert>
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <FirewallGroupField
                    type="mac-group"
                    label="Source MAC group"
                    value={source.macGroup}
                    onChange={(macGroup) => change({ source: { ...source, macGroup } })}
                  />
                  <FirewallGroupField
                    type="mac-group"
                    label="Destination MAC group"
                    value={destination.macGroup}
                    onChange={(macGroup) => change({ destination: { ...destination, macGroup } })}
                  />
                </SimpleGrid>
              </Stack>
            </OptionalFieldset>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}

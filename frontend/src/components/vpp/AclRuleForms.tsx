import { SimpleGrid, Stack } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { descriptionError, macError, networkError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import {
  ACL_ACTIONS,
  ipRuleFormat,
  ipv6PairError,
  macRuleFormat,
  type AclRuleFormat,
  type AclType,
  type IpRule,
  type MacRule,
  type RuleId,
} from '../../lib/vppAclForm'
import { queueChanges } from '../../store/pendingChanges'
import { TcpFlagFields } from '../firewall/RuleFields'
import FormDrawer from '../FormDrawer'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

export interface AclRuleFormProps<R> {
  /** The name of the ACL. */
  acl: string
  /** undefined = adding a new rule. */
  rule?: R & RuleId
  /** All rules of the ACL. */
  rules: Queued<RuleId>[]
  /** What to say if the rule can cut off the user. */
  lockout?: string
  onClose: () => void
}

interface RuleDrawerProps<R extends { action: string; description: string }> extends AclRuleFormProps<R> {
  type: AclType
  format: AclRuleFormat<R>
  children: (form: { values: R; change: (changed: Partial<R>) => void }) => ReactNode
}

const ACTION_LABELS: Record<string, string> = {
  permit: 'Permit',
  deny: 'Deny',
  'permit-reflect': 'Permit, and the answers too',
}

function RuleDrawer<R extends { action: string; description: string }>({
  type,
  format,
  acl,
  rule,
  rules,
  lockout,
  onClose,
  children,
}: RuleDrawerProps<R>) {
  const [initialNumber] = useState(rule?.number ?? nextRuleNumber(rules))
  const [numberInput, setNumberInput] = useState(initialNumber)
  const [values, setValues] = useState<R>(rule ?? format.blank)
  const number = numberInput.trim()
  const ops = format.toOps({ acl, number }, rule, values)
  const target = `${type === 'ip' ? 'IP' : 'MAC'} ACL ${acl} rule ${number}`
  const change = (changed: Partial<R>) => setValues((v) => ({ ...v, ...changed }))
  const description = values.description.trim()
  const permitsLess =
    ops.some(({ path }) => path.at(-1) !== 'description') && (values.action === 'deny' || (rule && rule.action !== 'deny'))

  return (
    <FormDrawer
      title={rule ? `Edit ${target}` : `Add rule to ${acl}`}
      dirty={ops.length > 0 || numberInput !== initialNumber}
      danger
      warning={permitsLess && lockout}
      onSubmit={() =>
        queueChanges(ops, { kind: rule ? 'changed' : 'new', text: target + (description && `: ${description}`) })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Rule number"
              inputMode="numeric"
              locked={!!rule}
              value={numberInput}
              onChange={setNumberInput}
              error={!rule && ruleNumberError(numberInput, rules, 4_294_967_295)}
              hint="The rules are checked in this order. The first one that matches decides."
            />
            <SelectField
              label="Action"
              required
              data-autofocus
              options={ACL_ACTIONS[type]}
              labels={ACTION_LABELS}
              empty="Choose an action"
              value={values.action}
              onChange={(action) => change({ action } as Partial<R>)}
              error={submitted && !values.action && 'Choose an action.'}
              hint={
                type === 'ip'
                  ? 'An ACL looks at each packet alone. With the third choice, the answers may pass the other way without a rule.'
                  : undefined
              }
            />
          </SimpleGrid>
          {children({ values, change })}
          <TextField
            label="Description"
            value={values.description}
            onChange={(description) => change({ description } as Partial<R>)}
            error={descriptionError(values.description)}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

/** A port or a range of ports, without names. */
function portsError(input: string): string | undefined {
  const [from, to = from, ...rest] = input.trim().split('-')
  const isWrong = [from, to].some((port) => port === '' || numberError(port, 1, 65535))
  if (input.trim() && (rest.length > 0 || isWrong || Number(from) > Number(to))) return 'Enter a port or a range like 80-90.'
}

const netError = (input: string) =>
  input.trim() && !input.includes('/') ? 'Enter a prefix like 192.0.2.0/24, or /32 for one address.' : networkError(input)

export function IpRuleForm(props: AclRuleFormProps<IpRule>) {
  return (
    <RuleDrawer {...props} type="ip" format={ipRuleFormat}>
      {({ values, change }) => {
        const { protocol, tcpFlags, tcpFlagsUnset } = values
        const hasFlags = tcpFlags.length + tcpFlagsUnset.length > 0
        const place = (label: string, prefix: 'sourcePrefix' | 'destinationPrefix', port: 'sourcePort' | 'destinationPort') => (
          <>
            <TextField
              label={label}
              placeholder="any IPv4"
              value={values[prefix]}
              onChange={(value) => change({ [prefix]: value })}
              error={netError(values[prefix]) ?? (prefix === 'destinationPrefix' ? ipv6PairError(values) : undefined)}
              hint="A prefix. For IPv6, both source and destination are needed: ::/0 is everything."
            />
            <TextField
              label={`${label} port`}
              placeholder="any"
              value={values[port]}
              onChange={(value) => change({ [port]: value })}
              error={portsError(values[port])}
              hint="A number or a range like 80-90, for tcp and udp."
            />
          </>
        )
        return (
          <>
            <SuggestField
              label="Protocol"
              placeholder="all"
              suggestions={['all', 'tcp', 'udp', 'icmp', 'ipv6-icmp', 'esp', 'gre']}
              value={protocol}
              onChange={(protocol) => change({ protocol })}
              error={hasFlags && protocol.trim() !== 'tcp' && 'TCP flags need tcp.'}
              hint="A name or a number."
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              {place('Source', 'sourcePrefix', 'sourcePort')}
              {place('Destination', 'destinationPrefix', 'destinationPort')}
            </SimpleGrid>
            <OptionalFieldset legend="TCP flags" empty={!hasFlags}>
              <Stack gap="xs">
                <TcpFlagFields values={values} onChange={change} />
              </Stack>
            </OptionalFieldset>
          </>
        )
      }}
    </RuleDrawer>
  )
}

export function MacRuleForm(props: AclRuleFormProps<MacRule>) {
  return (
    <RuleDrawer {...props} type="mac" format={macRuleFormat}>
      {({ values, change }) => (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Source MAC address"
            placeholder="any"
            value={values.mac}
            onChange={(mac) => change({ mac })}
            error={macError(values.mac)}
          />
          <TextField
            label="MAC mask"
            placeholder="ff:ff:ff:ff:ff:ff"
            value={values.mask}
            onChange={(mask) => change({ mask })}
            error={macError(values.mask)}
            hint="Which parts have to be the same. ff:ff:ff:00:00:00 stands for all cards of one maker."
          />
          <TextField
            label="Source"
            placeholder="any IPv4"
            value={values.prefix}
            onChange={(prefix) => change({ prefix })}
            error={netError(values.prefix)}
            hint="The addresses that this device may use. ::/0 is every IPv6 address."
          />
        </SimpleGrid>
      )}
    </RuleDrawer>
  )
}

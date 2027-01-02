import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import {
  accessListNetworkError,
  accessListRuleToOps,
  blankAccessListRule,
  describeLengths,
  hostError,
  inverseMaskError,
  isExtendedList,
  matchedLengths,
  neededNetwork,
  networkPrefix,
  splitNetwork,
  type AccessListEnd,
  type AccessListNode,
  type AccessListRuleValues,
} from '../../lib/accessListForm'
import { descriptionError } from '../../lib/fieldChecks'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import Fieldset from '../Fieldset'
import FormDrawer from '../FormDrawer'
import SelectField from '../SelectField'
import TextField from '../TextField'
import type { PolicyRuleFormProps } from './PolicySection'

/** The drawer for a rule of an access list. */
export default function AccessListRuleForm({
  node,
  kind,
  list,
  rule,
  rules,
  onClose,
}: PolicyRuleFormProps<AccessListRuleValues>) {
  const [numberInput, setNumberInput] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState<AccessListRuleValues>(rule ?? blankAccessListRule())

  const number = numberInput.trim()
  const target = `${kind} ${list} rule ${number}`
  const ops = accessListRuleToOps(node as AccessListNode, { list, number }, rule?.raw, values)
  const ipv6 = node === 'access-list6'
  const extended = !ipv6 && isExtendedList(list)

  function change(changed: Partial<AccessListRuleValues>) {
    setValues((v) => ({ ...v, ...changed }))
  }

  return (
    <FormDrawer
      title={rule ? `Edit ${target}` : `Add rule to ${kind} ${list}`}
      dirty={ops.length > 0}
      numbered
      onSubmit={() => queueChanges(ops, { kind: rule ? 'changed' : 'new', text: target })}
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
              error={!rule && ruleNumberError(numberInput, rules, 65535)}
              hint={rule ? undefined : 'Rules are checked from the lowest to the highest number. The first match wins.'}
            />
            <SelectField
              label="Action"
              required
              data-autofocus
              options={['permit', 'deny']}
              empty="Choose an action"
              value={values.action}
              onChange={(action) => change({ action })}
              error={submitted && !values.action && 'Choose an action.'}
              hint="What doesn't match any rule is denied."
            />
          </SimpleGrid>

          <EndFields
            legend="Network of the route (source)"
            ipv6={ipv6}
            extended={extended}
            end={values.source}
            onChange={(source) => change({ source })}
            submitted={submitted}
          />
          {extended && (
            <EndFields
              legend="Netmask of the route (destination)"
              netmask
              extended
              end={values.destination}
              onChange={(destination) => change({ destination })}
              submitted={submitted}
            />
          )}
          {!extended && values.destination.kind && (
            <Text size="xs" c="dimmed">
              The rule also has a destination, which VyOS ignores in this list.
            </Text>
          )}

          <TextField
            label="Description"
            value={values.description}
            onChange={(description) => change({ description })}
            error={descriptionError(values.description)}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

interface EndFieldsProps {
  legend: string
  ipv6?: boolean
  /** Compares the netmask of the route instead of its address. */
  netmask?: boolean
  /** Whether the list also compares the netmask. */
  extended: boolean
  end: AccessListEnd
  onChange: (end: AccessListEnd) => void
  submitted: boolean
}

function EndFields({ legend, ipv6 = false, netmask = false, extended, end, onChange, submitted }: EndFieldsProps) {
  const change = (changed: Partial<AccessListEnd>) => onChange({ ...end, ...changed })
  const missing = (value: string) => submitted && !value.trim() && (netmask ? 'Enter a netmask.' : 'Enter an address.')
  const invalid =
    end.kind === 'host' ? hostError(end) : (accessListNetworkError(end, ipv6) ?? (!ipv6 && inverseMaskError(end, extended)))
  const { text, warning } = invalid ? {} : explain(end, ipv6, netmask, extended)
  const hasLength = !ipv6 && end.network.includes('/') && !accessListNetworkError(end, false)

  return (
    <Fieldset legend={legend}>
      <Stack gap="xs">
        <SelectField
          label="Matches"
          required
          options={ipv6 ? ['any', 'network'] : ['any', 'host', 'network']}
          labels={
            netmask
              ? { any: 'routes of any length', host: 'one length', network: 'a range of lengths' }
              : { any: 'any network', host: 'one address', network: ipv6 ? 'a network' : 'a network with inverse mask' }
          }
          empty="Choose what matches"
          value={end.kind}
          onChange={(kind) => change({ kind: kind as AccessListEnd['kind'] })}
          error={submitted && !end.kind && 'Choose what matches.'}
          hint={
            netmask
              ? "VyOS calls this the destination, but compares it with the netmask of the route: 255.255.255.0 stands for /24. It's not an address that traffic goes to."
              : undefined
          }
        />
        {end.kind === 'host' && (
          <TextField
            label={netmask ? 'Netmask' : 'Address'}
            required
            placeholder={netmask ? '255.255.255.0' : '192.0.2.0'}
            value={end.host}
            onChange={(host) => change({ host })}
            error={missing(end.host) || hostError(end)}
          />
        )}
        {end.kind === 'network' && ipv6 && (
          <>
            <TextField
              label="Network"
              required
              placeholder="2001:db8::/32"
              value={end.network}
              onChange={(network) => change({ network })}
              error={missing(end.network) || accessListNetworkError(end, true)}
            />
            <CheckField
              label="Only this network, not the smaller ones inside"
              value={end.exact}
              onChange={(exact) => change({ exact })}
            />
          </>
        )}
        {end.kind === 'network' && !ipv6 && (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label={netmask ? 'Netmask' : 'Network'}
              required
              placeholder={netmask ? '255.255.0.0' : '192.0.2.0'}
              value={end.network}
              onChange={(network) => change({ network })}
              error={missing(end.network) || accessListNetworkError(end, false)}
              hint={netmask ? undefined : 'You can also enter 192.0.2.0/24. The inverse mask is then filled in.'}
            />
            <TextField
              label="Inverse mask"
              required={extended && !hasLength}
              placeholder={hasLength ? splitNetwork(end).inverseMask : netmask ? '0.0.255.0' : '0.0.0.255'}
              value={end.inverseMask}
              onChange={(inverseMask) => change({ inverseMask })}
              error={inverseMaskError(end, extended && submitted)}
              hint="The opposite of a netmask: 255 stands for numbers that don't matter, and 0 for those that have to be the same."
            />
          </SimpleGrid>
        )}
        {text && (
          <Text size="xs" c="dimmed">
            {text}
          </Text>
        )}
        {warning && (
          <Alert color="yellow" py="xs">
            {warning}
          </Alert>
        )}
      </Stack>
    </Fieldset>
  )
}

/** What the valid input means for routes. */
function explain(end: AccessListEnd, ipv6: boolean, netmask: boolean, extended: boolean): { text?: string; warning?: string } {
  if (end.kind === '' || end.kind === 'any' || !(end.kind === 'host' ? end.host : end.network).trim()) return {}
  if (ipv6) {
    const network = end.network.trim()
    return { text: end.exact ? `Matches only the route ${network}.` : `Matches ${network} and all smaller networks inside.` }
  }

  const needed = end.kind === 'network' ? neededNetwork(end) : undefined
  if (needed) {
    return { warning: `No route matches: with this inverse mask, enter ${needed} as the ${netmask ? 'netmask' : 'network'}.` }
  }
  if (netmask) {
    const lengths = describeLengths(matchedLengths(end))
    return lengths
      ? { text: `Matches routes with the length ${lengths}.` }
      : { warning: 'No route matches: this is no netmask, such as 255.255.255.0 for /24.' }
  }
  const startsAt = (address: string) => ({
    text: `Matches all routes that start at ${address}, ${extended ? 'if their length matches below' : `such as ${address}/24`}.`,
  })
  if (end.kind === 'host') return startsAt(end.host.trim())
  const prefix = networkPrefix(end)
  if (prefix?.endsWith('/32')) return startsAt(prefix.slice(0, -3))
  return {
    text: prefix
      ? `This is ${prefix}. Matches all routes whose address is in it, ${extended ? 'if their length matches below' : 'whatever their length'}.`
      : 'Matches routes whose address has the same numbers where the inverse mask is 0.',
  }
}

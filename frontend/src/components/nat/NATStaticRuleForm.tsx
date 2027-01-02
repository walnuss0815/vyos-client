import { Checkbox, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useAppConnection } from '../../hooks/useAppConnection'
import { descriptionError, ipv4Error } from '../../lib/fieldChecks'
import {
  blankStaticFormValues,
  staticFormToOps,
  staticToFormValues,
  type NATStaticFormValues,
} from '../../lib/natStaticForm'
import type { NATStaticRule } from '../../lib/natTypes'
import { cutsWarning, staticCarriesApp } from '../../lib/natWarnings'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import TextField from '../TextField'

interface NATStaticRuleFormProps {
  /** undefined = creating a new rule. */
  rule?: NATStaticRule
  /** All rules of the list. */
  rules: Queued<NATStaticRule>[]
  onClose: () => void
}

/** The drawer to add or edit a static (one-to-one) NAT rule. */
export default function NATStaticRuleForm({ rule, rules, onClose }: NATStaticRuleFormProps) {
  const [ruleNumber, setRuleNumber] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState(rule ? staticToFormValues(rule) : blankStaticFormValues())

  const number = ruleNumber.trim()
  const ops = staticFormToOps(number, rule, values)
  const { app } = useAppConnection()
  // Taking the rule away from the external address that the user reached this app with cuts that way.
  const leaves =
    rule &&
    staticCarriesApp(rule.destinationAddress, app, rule.interfaceName) &&
    !staticCarriesApp(values.destinationAddress, app, values.interfaceName)

  function update<K extends keyof NATStaticFormValues>(key: K, value: NATStaticFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }))
  }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: rule ? 'changed' : 'new',
      text: `static NAT rule ${number}${description && `: ${description}`}`,
    })
  }

  return (
    <FormDrawer
      title={rule ? `Edit static NAT rule ${number}` : 'Add static NAT rule'}
      dirty={ops.length > 0}
      warning={leaves && cutsWarning('change', false)}
      danger
      numbered
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="xs">
          <TextField
            label="Description"
            data-autofocus
            value={values.description}
            onChange={(value) => update('description', value)}
            error={descriptionError(values.description)}
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs" verticalSpacing="xs">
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
              required
              placeholder="eth0"
              value={values.interfaceName}
              onChange={(value) => update('interfaceName', value)}
              error={submitted && !values.interfaceName.trim() && 'Enter an interface.'}
              hint="Where traffic to the external address enters the router. Use any for all interfaces."
            />
            <TextField
              label="Destination address"
              required
              placeholder="192.0.2.30"
              value={values.destinationAddress}
              onChange={(value) => update('destinationAddress', value)}
              error={
                (submitted && !values.destinationAddress.trim() && 'Enter an address.') ||
                ipv4Error(values.destinationAddress)
              }
              hint="The external address. The internal host also sends with it, so the rule works in both directions."
            />
            <TextField
              label="Translation address"
              required
              placeholder="192.168.1.10"
              value={values.translationAddress}
              onChange={(value) => update('translationAddress', value)}
              error={
                (submitted && !values.translationAddress.trim() && 'Enter an address.') ||
                ipv4Error(values.translationAddress)
              }
              hint="The internal address that belongs to the external one."
            />
          </SimpleGrid>
          <Checkbox label="Log matches" checked={values.log} onChange={(e) => update('log', e.target.checked)} />
        </Stack>
      )}
    </FormDrawer>
  )
}

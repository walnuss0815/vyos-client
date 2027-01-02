import { SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useOps } from '../../hooks/useOps'
import { descriptionError, prefixError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  blankPolicyListRule,
  largeCommunityError,
  policyListRuleToOps,
  prefixLengthError,
  type PolicyListRuleValues,
} from '../../lib/policyListForm'
import type { PolicyNode } from '../../lib/policyParse'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import SelectField from '../SelectField'
import TextField from '../TextField'
import type { PolicyRuleFormProps } from './PolicySection'

/** The field with the expression, for the lists that have one. */
const EXPRESSIONS: Partial<Record<PolicyNode, { placeholder: string; hint: string }>> = {
  'as-path-list': {
    placeholder: '^64512',
    hint: 'A regular expression for the AS numbers the route went through. ^64512 matches paths that start with AS 64512.',
  },
  'community-list': {
    placeholder: '64512:100',
    hint: 'One or more communities the route must have, a name like no-export, or a regular expression.',
  },
  'extcommunity-list': {
    placeholder: 'rt 64512:100',
    hint: 'rt stands for a route target, soo for the site of origin.',
  },
  'large-community-list': {
    placeholder: '64512:1:1',
    hint: 'Three numbers with colons between them, or a regular expression. Has room for AS numbers above 65535.',
  },
}

/** The drawer for a rule of a prefix, AS path or community list. */
export default function PolicyListRuleForm({
  node,
  kind,
  list,
  rule,
  rules,
  onClose,
}: PolicyRuleFormProps<PolicyListRuleValues>) {
  const [numberInput, setNumberInput] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState<PolicyListRuleValues>(rule ?? blankPolicyListRule())

  const number = numberInput.trim()
  const target = `${kind} ${list} rule ${number}`
  const { ops, hasField } = useOps(
    () => policyListRuleToOps(node, { list, number }, rule, values),
    (clean) => setValues((v) => clean(v, rule)),
  )
  const expression = EXPRESSIONS[node]
  const ipv6 = node === 'prefix-list6'

  const field = fieldOf<PolicyListRuleValues>({
    values,
    update: (key, value) => setValues((v) => ({ ...v, [key]: value })),
    hasField,
  })

  function lengthsError() {
    if (values.ge.trim() && values.le.trim() && Number(values.ge) > Number(values.le)) {
      return "Can't be below the shortest length."
    }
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
              {...field('action')}
              error={submitted && !values.action && 'Choose an action.'}
              hint="What doesn't match any rule is denied."
            />
          </SimpleGrid>
          {expression ? (
            <TextField
              label="Expression"
              required
              placeholder={expression.placeholder}
              hint={expression.hint}
              {...field('regex')}
              error={
                (submitted && !values.regex.trim() && 'Enter an expression.') ||
                (node === 'large-community-list' && largeCommunityError(values.regex))
              }
            />
          ) : (
            <>
              <TextField
                label="Prefix"
                required
                placeholder={ipv6 ? '2001:db8::/32' : '192.0.2.0/24'}
                {...field('prefix')}
                error={(submitted && !values.prefix.trim() && 'Enter a prefix.') || prefixError(values.prefix, ipv6)}
                hint="Matches only this exact network, unless you allow other lengths below."
              />
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Shortest length (ge)"
                  inputMode="numeric"
                  {...field('ge')}
                  error={prefixLengthError(values.ge, values.prefix, ipv6)}
                  hint={`Also matches smaller networks inside the prefix, from this length on. ${
                    ipv6 ? '2001:db8::/32 with 48 to 64' : '10.0.0.0/8 with 16 to 24'
                  } matches all of those lengths, but not the prefix itself.`}
                />
                <TextField
                  label="Longest length (le)"
                  inputMode="numeric"
                  {...field('le')}
                  error={prefixLengthError(values.le, values.prefix, ipv6) ?? lengthsError()}
                />
              </SimpleGrid>
            </>
          )}
          <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />
        </Stack>
      )}
    </FormDrawer>
  )
}

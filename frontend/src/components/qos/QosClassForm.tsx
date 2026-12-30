import { Stack } from '@mantine/core'
import { useState } from 'react'
import { useOps } from '../../hooks/useOps'
import { newNameError, numberError } from '../../lib/fieldChecks'
import {
  BLANK_QOS_CLASS,
  QOS_POLICY_TYPES,
  qosClassToOps,
  type QosClass,
  type QosPolicy,
} from '../../lib/qosPolicyForm'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import TextField from '../TextField'
import { MatchesField, MatchGroupsField } from './QosMatchFields'
import QosOptionFields from './QosOptionFields'

interface QosClassFormProps {
  policy: QosPolicy
  /** undefined = adding a new class. */
  entry?: QosClass
  classes: Queued<QosClass>[]
  /** The names of the match groups that can be used. */
  matchGroups: string[]
  isChecked: boolean
  onClose: () => void
}

/** The next free number. A priority queue only has seven, and the lowest is
 * the most important. */
function nextNumber(classes: Queued<QosClass>[], to: number) {
  if (to >= 10) return nextRuleNumber(classes)
  const used = classes.map(({ number }) => number)
  return Array.from({ length: to }, (_, i) => String(i + 1)).find((number) => !used.includes(number)) ?? ''
}

/** The drawer to add or edit a class of a policy. */
export default function QosClassForm({ policy, entry, classes, matchGroups, isChecked, onClose }: QosClassFormProps) {
  const { from, to } = QOS_POLICY_TYPES[policy.type].classes ?? { from: 1, to: 4095 }
  const [initial] = useState(entry ?? { ...BLANK_QOS_CLASS, number: nextNumber(classes, to) })
  const [values, setValues] = useState(initial)

  const number = values.number.trim()
  const { ops, hasField } = useOps(
    () => qosClassToOps(policy, entry, values),
    (clean) => setValues((v) => clean(v, entry)),
  )
  const update = (changed: Partial<QosClass>) => setValues((v) => ({ ...v, ...changed }))

  function classNumberError() {
    if (!/^[1-9]\d*$/.test(number)) return `Enter a number from ${from} to ${to}.`
    const others = classes.map(({ number, queued }) => ({ name: number, queued }))
    return numberError(number, from, to) ?? newNameError(number, others)
  }

  return (
    <FormDrawer
      title={entry ? `Edit class ${number}` : 'Add class'}
      dirty={entry ? ops.length > 0 : values !== initial}
      onSubmit={() =>
        queueChanges(ops, { kind: entry ? 'changed' : 'new', text: `QoS policy ${policy.name} class ${number}` })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Class number"
            required={!entry}
            disabled={!!entry}
            data-autofocus={entry ? undefined : true}
            inputMode="numeric"
            value={values.number}
            onChange={(number) => update({ number })}
            error={!entry && classNumberError()}
            hint={policy.type === 'priority-queue' ? 'The class with the lowest number is always sent first.' : undefined}
          />
          <QosOptionFields
            type={policy.type}
            of="class"
            values={values}
            onChange={update}
            submitted={submitted}
            hasField={hasField}
            // Without a rate, a new class could never be used.
            isChecked={isChecked || !entry}
          />
          <MatchesField value={values.matches} onChange={(matches) => update({ matches })} submitted={submitted} />
          <MatchGroupsField
            value={values.matchGroups}
            onChange={(matchGroups) => update({ matchGroups })}
            names={matchGroups}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

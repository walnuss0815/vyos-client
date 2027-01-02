import { BLANK_QOS_POLICY, QOS_POLICY_TYPES, type QosPolicy, type QosPolicyValues } from '../../lib/qosPolicyForm'
import type { Queued } from '../../lib/queuedRows'
import type { ConfigOp } from '../../lib/vyosApi'
import EntryDrawer from '../EntryDrawer'
import Fieldset from '../Fieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'
import QosOptionFields from './QosOptionFields'
import QosPrecedenceFields from './QosPrecedenceFields'

interface QosPolicyFormProps {
  /** undefined = adding a new policy. */
  policy?: QosPolicy
  /** Of all types: a name can only be used once. */
  policies: Queued<QosPolicy>[]
  isChecked: boolean
  toOps: (before: QosPolicyValues | undefined, after: QosPolicyValues) => ConfigOp[]
  onClose: () => void
}

/** The drawer to add a policy, or to edit one of a type without classes. */
export default function QosPolicyForm({ policy, policies, isChecked, toOps, onClose }: QosPolicyFormProps) {
  return (
    <EntryDrawer
      noun="QoS policy"
      entry={policy}
      blank={BLANK_QOS_POLICY}
      rows={policies}
      toOps={toOps}
      namePlaceholder="WAN-OUT"
      checkName={(name) =>
        /^[A-Za-z0-9][-_A-Za-z0-9]*$/.test(name) ? undefined : 'Use letters, digits, - and _, and start with a letter or a digit.'
      }
      onClose={onClose}
    >
      {({ values, update, submitted, hasField }) => {
        const { help, classes, hasPrecedences } = QOS_POLICY_TYPES[values.type]
        const options = {
          type: values.type,
          submitted,
          hasField,
          // Without a rate, a new policy could never be used.
          isChecked: isChecked || !policy,
        }
        const hasRate = classes?.defaultOptions.some((option) => option === 'bandwidth' || option === 'linkshareM2')

        return (
          <>
            {policy ? (
              <TextField
                label="Type"
                value={QOS_POLICY_TYPES[values.type].label}
                onChange={() => {}}
                hint={help}
                locked
              />
            ) : (
              <SelectField
                label="Type"
                required
                value={values.type}
                onChange={(type) => update('type', type)}
                options={Object.keys(QOS_POLICY_TYPES)}
                labels={Object.fromEntries(Object.entries(QOS_POLICY_TYPES).map(([value, { label }]) => [value, label]))}
                hint={classes ? `${help} Add the classes on the page of the policy.` : help}
              />
            )}
            <QosOptionFields
              {...options}
              // Another type has other options and defaults.
              key={values.type}
              of="policy"
              values={values}
              onChange={(changed) =>
                Object.entries(changed).forEach(([key, value]) => update(key as keyof QosPolicy, value as never))
              }
            />
            {hasPrecedences && (
              <QosPrecedenceFields
                value={values.precedences}
                onChange={(precedences) => update('precedences', precedences)}
              />
            )}
            {hasRate && (
              <Fieldset legend="Traffic without a class">
                <QosOptionFields
                  {...options}
                  key={values.type}
                  of="default"
                  values={values.default}
                  onChange={(changed) => update('default', { ...values.default, ...changed })}
                  only={['bandwidth', 'ceiling', 'linkshareM2']}
                />
              </Fieldset>
            )}
          </>
        )
      }}
    </EntryDrawer>
  )
}

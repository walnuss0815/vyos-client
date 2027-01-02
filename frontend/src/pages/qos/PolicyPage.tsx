import { Badge, Button, Fieldset, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntryPage from '../../components/EntryPage'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import QosClassForm from '../../components/qos/QosClassForm'
import QosOptionFields from '../../components/qos/QosOptionFields'
import { useQosConfig } from '../../hooks/useQosConfig'
import { keptEntries } from '../../lib/formFields'
import { describeQosMatch } from '../../lib/qosMatchForm'
import {
  BLANK_QOS_POLICY,
  parseQosPolicies,
  QOS_POLICY_TYPES,
  qosClassPath,
  qosPolicyPath,
  qosPolicyToOps,
  type QosClass,
  type QosPolicy,
  type QosPolicyValues,
} from '../../lib/qosPolicyForm'
import { compareNumbers } from '../../lib/sortable'

const columns = (type: string): Column<QosClass>[] => [
  {
    label: 'Class',
    render: ({ number }) => number,
    compare: (a, b) => compareNumbers(Number(a.number), Number(b.number)),
    mono: true,
  },
  { label: 'Description', render: ({ description }) => description },
  { label: 'Traffic', render: describeTraffic, mono: true },
  ...(QOS_POLICY_TYPES[type]?.classes?.options.includes('queueType')
    ? [{ label: 'Queue', render: ({ queueType }: QosClass) => queueType || (type === 'shaper' ? 'fq-codel' : 'drop-tail') }]
    : []),
  ...(['shaper', 'shaper-hfsc', 'limiter'].includes(type)
    ? [{ label: 'Bandwidth', render: (cls: QosClass) => describeRate(type, cls), mono: true }]
    : []),
]

function describeTraffic({ matches, matchGroups }: QosClass) {
  const parts = [...matches.map(describeQosMatch), ...matchGroups.map((group) => `group ${group}`)]
  return parts.join('; ') || 'none, because nothing matches'
}

function describeRate(type: string, cls: QosClass) {
  if (type === 'shaper-hfsc') {
    const rates = [
      cls.linkshareM2 && `share ${cls.linkshareM2}`,
      cls.realtimeM2 && `guaranteed ${cls.realtimeM2}`,
      cls.upperlimitM2 && `up to ${cls.upperlimitM2}`,
    ]
    return rates.filter(Boolean).join(', ')
  }
  const bandwidth = cls.bandwidth || (type === 'shaper' ? 'auto' : 'missing')
  return bandwidth + (cls.ceiling && `, up to ${cls.ceiling}`)
}

export default function PolicyPage() {
  const { type = '', name = '' } = useParams()
  const qos = useQosConfig()
  const path = qosPolicyPath(type, name)
  const find = (policies: QosPolicy[]) => policies.find((policy) => policy.type === type && policy.name === name)
  const committed = find(parseQosPolicies(qos.committed)) ?? { ...BLANK_QOS_POLICY, type, name }
  const policy = QOS_POLICY_TYPES[type]?.classes && find(qos.policies)
  const classes = qos.rows(
    (tree) => find(parseQosPolicies(tree))?.classes ?? [],
    ({ number }) => qosClassPath({ type, name }, number),
  )
  const [form, setForm] = useState<{ entry?: QosClass }>()
  const users = qos.usersOfPolicy(name)

  const addButton = <Button onClick={() => setForm({})}>Add class</Button>

  return (
    <LoadState loaded={qos.loaded} isError={qos.isError} error="Failed to load QoS configuration.">
      <EntryPage
        back={{ to: '/qos/policies', label: 'Policies' }}
        kind="QoS policy"
        name={name}
        row={policy}
        path={path}
        warning={qos.policyWarning(name)}
        badges={
          <>
            <Badge color="gray">{QOS_POLICY_TYPES[type]?.label}</Badge>
            {users ? (
              <Text size="sm">
                Used by{' '}
                <Text span inherit ff="monospace">
                  {users}
                </Text>
              </Text>
            ) : (
              <Badge color="gray">Not used</Badge>
            )}
          </>
        }
      >
        {(row) => (
          <>
            <CommitProblems problems={qos.problems} />
            <Section
              title="Classes"
              help="Each class treats some of the traffic differently. A match decides what belongs to it."
              action={addButton}
            >
              <DataTable
                rows={classes}
                rowKey={({ number }) => number}
                columns={columns(type)}
                actions={(entry) => {
                  const target = `class ${entry.number}`
                  return (
                    <>
                      {entry.queued !== 'deleted' && (
                        <RowAction kind="edit" target={target} onClick={() => setForm({ entry })} />
                      )}
                      <DeleteAction row={entry} path={qosClassPath(row, entry.number)} target={target} />
                    </>
                  )
                }}
                empty="No classes yet. All traffic is treated the same."
                emptyAction={addButton}
              />
            </Section>

            <Section title="Settings">
              <SettingsForm<QosPolicyValues>
                target={`QoS policy ${name}`}
                saved={row}
                committed={committed}
                toOps={qosPolicyToOps}
                long
              >
                {({ values, update, submitted, hasField }) => (
                  <Stack gap="sm">
                    <QosOptionFields
                      type={type}
                      of="policy"
                      values={values}
                      onChange={(changed) =>
                        Object.entries(changed).forEach(([key, value]) =>
                          update(key as keyof QosPolicyValues, value as never),
                        )
                      }
                      submitted={submitted}
                      hasField={hasField}
                      isChecked={qos.isChecked}
                    />
                    <Fieldset legend="Traffic without a class">
                      <QosOptionFields
                        type={type}
                        of="default"
                        values={values.default}
                        onChange={(changed) => update('default', { ...values.default, ...changed })}
                        submitted={submitted}
                        hasField={hasField}
                        isChecked={qos.isChecked}
                      />
                    </Fieldset>
                  </Stack>
                )}
              </SettingsForm>
            </Section>

            {form && (
              <QosClassForm
                policy={row}
                entry={form.entry}
                classes={classes}
                matchGroups={keptEntries(qos.matchGroups).map((group) => group.name)}
                isChecked={qos.isChecked}
                onClose={() => setForm(undefined)}
              />
            )}
          </>
        )}
      </EntryPage>
    </LoadState>
  )
}

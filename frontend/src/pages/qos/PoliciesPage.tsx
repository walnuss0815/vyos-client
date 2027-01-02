import { Anchor, Badge, Button } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import StatusPanel from '../../components/StatusPanel'
import QosPolicyForm from '../../components/qos/QosPolicyForm'
import { useQosConfig } from '../../hooks/useQosConfig'
import { useQosStatus, type QosClassStatus } from '../../hooks/useQosStatus'
import { parseQosInterfaces } from '../../lib/qosInterfaceForm'
import { parseQosPolicies, QOS_POLICY_TYPES, qosPolicyPath, type QosPolicy } from '../../lib/qosPolicyForm'
import { compareNames, compareStrings } from '../../lib/sortable'

const labelOf = ({ type }: QosPolicy) => QOS_POLICY_TYPES[type].label

const statusColumns: Column<QosClassStatus>[] = [
  { label: 'Interface', render: (row) => row.interface, mono: true },
  { label: 'Class', render: (row) => (row.class === 'root' ? 'all' : row.class), mono: true },
  { label: 'Queue', render: (row) => row.type, mono: true },
  { label: 'Bandwidth', render: (row) => row.bandwidth },
  { label: 'Up to', render: (row) => row.maxBw },
  { label: 'Sent', render: (row) => row.bytes },
  { label: 'Packets', render: (row) => row.packets },
  { label: 'Dropped', render: (row) => row.drops },
  { label: 'Waiting', render: (row) => row.waiting },
]
const delayColumn: Column<QosClassStatus> = { label: 'Delay', render: (row) => row.delay }

/** The interfaces that VyOS has a live state for. */
function watchedInterfaces(qos: unknown) {
  const policies = parseQosPolicies(qos)
  const using = (type: string) =>
    parseQosInterfaces(qos)
      .filter(({ egress }) => policies.some((policy) => policy.type === type && policy.name === egress))
      .map(({ name }) => name)
  return { shaper: using('shaper'), cake: using('cake') }
}

export default function PoliciesPage() {
  const { policies, committed, problems, isChecked, usersOfPolicy, policyToOps, policyWarning, loaded, isError } =
    useQosConfig()
  const status = useQosStatus(watchedInterfaces(committed))
  const [form, setForm] = useState<{ policy?: QosPolicy }>()

  const columns: Column<QosPolicy>[] = [
    {
      label: 'Name',
      render: ({ type, name }) =>
        QOS_POLICY_TYPES[type].classes ? (
          <Anchor component={Link} to={`/qos/policies/${type}/${encodeURIComponent(name)}`} inherit>
            {name}
          </Anchor>
        ) : (
          name
        ),
      compare: (a, b) => compareNames(a.name, b.name),
      mono: true,
    },
    { label: 'Type', render: labelOf, compare: (a, b) => compareStrings(labelOf(a), labelOf(b)) },
    { label: 'Bandwidth', render: describeBandwidth, mono: true },
    {
      label: 'Classes',
      render: ({ type, classes }) => QOS_POLICY_TYPES[type].classes && classes.length,
    },
    { label: 'Used by', render: ({ name }) => usersOfPolicy(name) || 'nothing' },
    { label: 'Description', render: ({ description }) => description },
  ]

  const addButton = <Button onClick={() => setForm({})}>Add policy</Button>

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load QoS configuration.">
      <CommitProblems problems={problems} />
      <StatusPanel
        query={status}
        error="Failed to load the QoS status."
        notRunning={!status.isEnabled && 'VyOS only has a status for interfaces with an outgoing policy of the type Shaper or CAKE.'}
      >
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(row) => `${row.interface} ${row.class}`}
            columns={rows.some(({ delay }) => delay) ? [...statusColumns, delayColumn] : statusColumns}
            empty="No status yet."
          />
        )}
      </StatusPanel>

      <AreaAction>{addButton}</AreaAction>
      <Section title="Policies">
        <DataTable
          rows={policies.filter(({ type }) => type in QOS_POLICY_TYPES)}
          rowKey={({ type, name }) => `${type} ${name}`}
          columns={columns}
          badges={({ name, queued }: QosPolicy & { queued?: string }) =>
            queued === 'deleted' && usersOfPolicy(name) && <Badge color="red">Still in use</Badge>
          }
          actions={(policy) => {
            const target = `QoS policy ${policy.name}`
            return (
              <>
                {policy.queued !== 'deleted' && !QOS_POLICY_TYPES[policy.type].classes && (
                  <RowAction kind="edit" target={target} onClick={() => setForm({ policy })} />
                )}
                <DeleteAction
                  row={policy}
                  path={qosPolicyPath(policy.type, policy.name)}
                  target={target}
                  warning={policyWarning(policy.name)}
                />
              </>
            )
          }}
          empty="No QoS policies yet."
          emptyAction={addButton}
        />
      </Section>

      {form && (
        <QosPolicyForm
          policy={form.policy}
          policies={policies}
          isChecked={isChecked}
          toOps={policyToOps}
          onClose={() => setForm(undefined)}
        />
      )}
    </LoadState>
  )
}

function describeBandwidth({ type, bandwidth, ...policy }: QosPolicy) {
  if (type === 'limiter') return policy.default.bandwidth
  if (type.startsWith('shaper') || type === 'random-detect') return bandwidth || 'auto'
  return bandwidth
}

import { Anchor, Badge, Button, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntryDrawer from '../../components/EntryDrawer'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import SelectField from '../../components/SelectField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useQosConfig } from '../../hooks/useQosConfig'
import { fieldOf, keptEntries } from '../../lib/formFields'
import {
  BLANK_QOS_INTERFACE,
  qosInterfacePath,
  qosInterfaceToOps,
  type QosInterface,
} from '../../lib/qosInterfaceForm'
import type { QosPolicy } from '../../lib/qosPolicyForm'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'

export default function InterfacesPage() {
  const { interfaces, policies, problems, loaded, isError } = useQosConfig()
  const [form, setForm] = useState<{ entry?: QosInterface }>()
  const kept = keptEntries(policies)

  function renderPolicy(name: string) {
    if (!name) return 'none'
    if (kept.some((policy) => policy.name === name)) return name
    return (
      <>
        {name}{' '}
        <Badge component="span" color="red">
          Missing
        </Badge>
      </>
    )
  }

  const columns: Column<QosInterface>[] = [
    { label: 'Interface', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    { label: 'Incoming', render: ({ ingress }) => renderPolicy(ingress), mono: true },
    { label: 'Outgoing', render: ({ egress }) => renderPolicy(egress), mono: true },
  ]
  const addButton = <Button onClick={() => setForm({})}>Add QoS interface</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load QoS configuration.">
        <CommitProblems problems={problems} />
        <DataTable
          rows={interfaces}
          rowKey={({ name }) => name}
          columns={columns}
          actions={(entry) => {
            const target = `QoS interface ${entry.name}`
            return (
              <>
                {entry.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setForm({ entry })} />
                )}
                <DeleteAction row={entry} path={qosInterfacePath(entry.name)} target={target} />
              </>
            )
          }}
          empty="No interface has a QoS policy yet."
          emptyAction={addButton}
        />
        <Text size="xs" c="dimmed" mt="xs">
          For incoming traffic, there are only limiters, which drop what is too much. To shape it with the other types,
          redirect it to an{' '}
          <Anchor component={Link} to="/interfaces/more/input" inherit>
            input interface
          </Anchor>{' '}
          and give that one a policy for outgoing traffic.
        </Text>
      </LoadState>

      {form && (
        <InterfaceForm entry={form.entry} interfaces={interfaces} policies={kept} onClose={() => setForm(undefined)} />
      )}
    </>
  )
}

interface InterfaceFormProps {
  /** undefined = assigning policies to another interface. */
  entry?: QosInterface
  interfaces: Queued<QosInterface>[]
  policies: QosPolicy[]
  onClose: () => void
}

function InterfaceForm({ entry, interfaces, policies, onClose }: InterfaceFormProps) {
  // VyOS only accepts limiters for incoming traffic, and only the other types
  // for outgoing traffic.
  const limiters = policies.filter(({ type }) => type === 'limiter').map(({ name }) => name)
  const others = policies.filter(({ type }) => type !== 'limiter').map(({ name }) => name)

  return (
    <EntryDrawer
      noun="QoS interface"
      entry={entry}
      blank={BLANK_QOS_INTERFACE}
      rows={interfaces}
      toOps={qosInterfaceToOps}
      nameLabel="Interface"
      namePlaceholder="eth0"
      nameSuggestions={useInterfaceNames()}
      onClose={onClose}
    >
      {(form) => {
        const { ingress, egress } = form.values
        const field = fieldOf(form)
        return (
          <>
            <SelectField
              label="Outgoing traffic"
              options={[...others].sort(compareNames)}
              empty={others.length > 0 ? 'No policy' : 'No policy yet'}
              {...field('egress')}
              error={form.submitted && !ingress && !egress && 'Choose a policy for at least one direction.'}
              hint="All types but limiters."
            />
            <SelectField
              label="Incoming traffic"
              options={[...limiters].sort(compareNames)}
              empty={limiters.length > 0 ? 'No policy' : 'No limiter yet'}
              {...field('ingress')}
              hint="Only limiters."
            />
          </>
        )
      }}
    </EntryDrawer>
  )
}

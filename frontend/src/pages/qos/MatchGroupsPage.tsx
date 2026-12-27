import { Badge, Button } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntryDrawer from '../../components/EntryDrawer'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import TextField from '../../components/TextField'
import { MatchesField, MatchGroupsField } from '../../components/qos/QosMatchFields'
import { useQosConfig } from '../../hooks/useQosConfig'
import { descriptionError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries } from '../../lib/formFields'
import {
  BLANK_QOS_MATCH_GROUP,
  describeQosMatch,
  qosMatchGroupPath,
  qosMatchGroupToOps,
  type QosMatchGroup,
} from '../../lib/qosMatchForm'
import { compareNames } from '../../lib/sortable'

export default function MatchGroupsPage() {
  const { matchGroups, problems, usersOfMatchGroup, loaded, isError } = useQosConfig()
  const [form, setForm] = useState<{ group?: QosMatchGroup }>()

  const columns: Column<QosMatchGroup>[] = [
    { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    {
      label: 'Matches',
      render: ({ matches, groups }) =>
        [...matches.map(describeQosMatch), ...groups.map((group) => `group ${group}`)].join('; ') || 'none',
      mono: true,
    },
    { label: 'Used by', render: ({ name }) => usersOfMatchGroup(name) || 'nothing' },
    { label: 'Description', render: ({ description }) => description },
  ]
  const addButton = <Button onClick={() => setForm({})}>Add match group</Button>

  function deleteWarning(name: string) {
    const users = usersOfMatchGroup(name)
    if (users) return `Still used by ${users}. VyOS rejects the commit or ignores these conditions unless you change that too.`
  }

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load QoS configuration.">
        <CommitProblems problems={problems} />
        <DataTable
          rows={matchGroups}
          rowKey={({ name }) => name}
          columns={columns}
          badges={({ name, queued }: QosMatchGroup & { queued?: string }) =>
            queued === 'deleted' && usersOfMatchGroup(name) && <Badge color="red">Still in use</Badge>
          }
          actions={(group) => {
            const target = `QoS match group ${group.name}`
            return (
              <>
                {group.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setForm({ group })} />
                )}
                <DeleteAction
                  row={group}
                  path={qosMatchGroupPath(group.name)}
                  target={target}
                  warning={deleteWarning(group.name)}
                />
              </>
            )
          }}
          empty="No match groups yet. They hold conditions that several classes can share."
          emptyAction={addButton}
        />
      </LoadState>

      {form && (
        <EntryDrawer
          noun="QoS match group"
          entry={form.group}
          blank={BLANK_QOS_MATCH_GROUP}
          rows={matchGroups}
          toOps={qosMatchGroupToOps}
          namePlaceholder="VOICE"
          checkName={(name) => (/^-|[\s/]/.test(name) ? "Can't start with - or contain spaces and /." : undefined)}
          onClose={() => setForm(undefined)}
        >
          {(props) => {
            const field = fieldOf(props)
            return (
              <>
                <TextField
                  label="Description"
                  {...field('description')}
                  error={descriptionError(props.values.description)}
                />
                <MatchesField {...field('matches')} submitted={props.submitted} inGroup />
                <MatchGroupsField
                  {...field('groups')}
                  names={keptEntries(matchGroups)
                    .map(({ name }) => name)
                    .filter((name) => name !== props.values.name)}
                />
              </>
            )
          }}
        </EntryDrawer>
      )}
    </>
  )
}

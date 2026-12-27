import { Button, Paper, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import GroupForm from '../../components/firewall/GroupForm'
import { useFirewallConfig } from '../../hooks/useFirewallConfig'
import { groupPath } from '../../lib/firewallParse'
import { GROUP_TYPE_LABELS, GROUP_TYPES, type FirewallGroup } from '../../lib/firewallTypes'
import { compareStrings } from '../../lib/sortable'

const SHOWN_MEMBERS = 10

function describeMembers({ members, includes }: FirewallGroup): string {
  const more = members.length - SHOWN_MEMBERS
  return [
    ...members.slice(0, SHOWN_MEMBERS),
    more > 0 && `${more} more`,
    ...includes.map((name) => `all of ${name}`),
  ]
    .filter(Boolean)
    .join(', ')
}

const columns: Column<FirewallGroup>[] = [
  { label: 'Name', render: (group) => group.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Members', render: (group) => describeMembers(group) || 'none', mono: true },
  { label: 'Description', render: (group) => group.description },
]

export default function GroupsPage() {
  const { groups, loaded, isError } = useFirewallConfig()
  const [form, setForm] = useState<{ group?: FirewallGroup }>()

  const addButton = <Button onClick={() => setForm({})}>Add group</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load firewall configuration.">
        {GROUP_TYPES.filter((type) => groups.some((group) => group.type === type)).map((type) => (
          <Section key={type} title={GROUP_TYPE_LABELS[type]}>
            <DataTable
              rows={groups.filter((group) => group.type === type)}
              rowKey={(group) => group.name}
              columns={columns}
              actions={(group) => {
                const target = `${type} ${group.name}`
                return (
                  <>
                    {group.queued !== 'deleted' && (
                      <RowAction kind="edit" target={target} onClick={() => setForm({ group })} />
                    )}
                    <DeleteAction row={group} path={groupPath(type, group.name)} target={target} />
                  </>
                )
              }}
              empty=""
            />
          </Section>
        ))}
        {groups.length === 0 && (
          <Paper withBorder p="lg">
            <Stack align="center" gap="sm" c="dimmed" fz="sm">
              No groups yet.
              {addButton}
            </Stack>
          </Paper>
        )}
      </LoadState>

      {form && <GroupForm group={form.group} groups={groups} onClose={() => setForm(undefined)} />}
    </>
  )
}

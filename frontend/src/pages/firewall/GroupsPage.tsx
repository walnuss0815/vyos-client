import { Badge, Button, Paper, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import DynamicGroups from '../../components/firewall/DynamicGroups'
import GroupForm from '../../components/firewall/GroupForm'
import { useFirewallConfig } from '../../hooks/useFirewallConfig'
import { useFirewallGroupUses } from '../../hooks/useFirewallGroupUses'
import { dynamicGroupNames, groupPath } from '../../lib/firewallParse'
import { GROUP_TYPE_LABELS, GROUP_TYPES, groupTypeTitle, type FirewallGroup } from '../../lib/firewallTypes'
import { compareStrings } from '../../lib/sortable'

const MAX_SHOWN = 10

function shorten(values: string[]): string[] {
  const more = values.length - MAX_SHOWN
  return more > 0 ? [...values.slice(0, MAX_SHOWN), `${more} more`] : values
}

const describeMembers = ({ members, includes }: FirewallGroup) =>
  [...shorten(members), ...includes.map((name) => `all of ${name}`)].join(', ')

export default function GroupsPage() {
  const { groups, data } = useFirewallConfig()
  // Those on the router, because only they have members.
  const dynamicNames = dynamicGroupNames(data?.data)
  const { uses, loaded, isError } = useFirewallGroupUses()
  const [form, setForm] = useState<{ group?: FirewallGroup }>()

  const usersOf = ({ type, name }: FirewallGroup) =>
    shorten(uses.filter((use) => use.type === type && use.group === name).map((use) => use.user)).join(', ')

  const columns: Column<FirewallGroup>[] = [
    { label: 'Name', render: (group) => group.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
    { label: 'Members', render: (group) => describeMembers(group) || 'none', mono: true },
    { label: 'Used by', render: (group) => usersOf(group) || 'nothing' },
    { label: 'Description', render: (group) => group.description },
  ]

  const addButton = <Button onClick={() => setForm({})}>Add group</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load the groups and what uses them.">
        {GROUP_TYPES.filter((type) => groups.some((group) => group.type === type)).map((type) => (
          <Section key={type} title={`${groupTypeTitle(type)}s`}>
            <DataTable
              rows={groups.filter((group) => group.type === type)}
              rowKey={(group) => group.name}
              columns={columns}
              badges={(group) => group.queued === 'deleted' && usersOf(group) && <Badge color="red">Still in use</Badge>}
              actions={(group) => {
                const target = `${GROUP_TYPE_LABELS[type]} ${group.name}`
                const users = usersOf(group)
                return (
                  <>
                    {group.queued !== 'deleted' && (
                      <RowAction kind="edit" target={target} onClick={() => setForm({ group })} />
                    )}
                    <DeleteAction
                      row={group}
                      path={groupPath(type, group.name)}
                      target={target}
                      warning={
                        users && `Still used by ${users}. VyOS rejects the commit until nothing uses the group.`
                      }
                      warnNew
                    />
                  </>
                )
              }}
              empty=""
            />
          </Section>
        ))}
        {dynamicNames.length > 0 && <DynamicGroups names={dynamicNames} />}
        {groups.length === 0 && dynamicNames.length === 0 && (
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

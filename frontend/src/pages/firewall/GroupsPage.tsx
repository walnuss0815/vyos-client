import { Badge, Button, Paper, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadButton from '../../components/LoadButton'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import DynamicGroupMembers from '../../components/firewall/DynamicGroupMembers'
import GroupForm from '../../components/firewall/GroupForm'
import { useFirewallConfig } from '../../hooks/useFirewallConfig'
import { useFirewallGroupUses } from '../../hooks/useFirewallGroupUses'
import { useOnRequest } from '../../hooks/useOnRequest'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { groupPath, parseGroups } from '../../lib/firewallParse'
import {
  GROUP_TYPE_LABELS,
  GROUP_TYPES,
  groupTypeTitle,
  isDynamicType,
  type FirewallGroup,
  type GroupType,
} from '../../lib/firewallTypes'
import { compareStrings } from '../../lib/sortable'
import { getDynamicGroupMembers } from '../../lib/vyosApi'

const MAX_SHOWN = 10

function shorten(values: string[]): string[] {
  const more = values.length - MAX_SHOWN
  return more > 0 ? [...values.slice(0, MAX_SHOWN), `${more} more`] : values
}

const describeMembers = ({ members, includes }: FirewallGroup) =>
  [...shorten(members), ...includes.map((name) => `all of ${name}`)].join(', ')

const isStaticType = (type: GroupType) => type !== 'remote-group' && !isDynamicType(type)

/** The types with the same columns share a table. */
const SECTIONS: { title: string; types: GroupType[]; help?: string }[] = [
  { title: 'Static groups', types: GROUP_TYPES.filter(isStaticType) },
  {
    title: 'Remote groups',
    types: ['remote-group'],
    help: 'VyOS loads each list from a web server, by default every 5 minutes, and after every commit that changes the firewall. If the server is gone, the last list stays. Lines that are no addresses are left out, so a wrong page makes the group empty.',
  },
  {
    title: 'Dynamic groups',
    types: GROUP_TYPES.filter(isDynamicType),
    help: 'Firewall rules add addresses while the router runs. Temporary blocking: one rule adds whoever tries a closed port for an hour, and an earlier one drops everything from the group. Port knocking: one rule adds whoever contacts a secret port for 30 seconds, and only this group may use SSH.',
  },
]

export default function GroupsPage() {
  const { groups, data } = useFirewallConfig()
  const { has } = useRouterOptions()
  // Only groups on the router can have members.
  const hasDynamicGroups = parseGroups(data?.data).some(({ type }) => isDynamicType(type))
  const members = useOnRequest(['dynamic-group-members'], getDynamicGroupMembers)
  const { uses, loaded, isError } = useFirewallGroupUses()
  const [form, setForm] = useState<{ group?: FirewallGroup }>()

  const usesOf = ({ type, name }: FirewallGroup) => uses.filter((use) => use.type === type && use.group === name)
  const describeUses = (found: typeof uses) => shorten([...new Set(found.map((use) => use.user))]).join(', ')
  const usersOf = (group: FirewallGroup) => describeUses(usesOf(group))

  const name: Column<FirewallGroup> = {
    label: 'Name',
    render: (group) => group.name,
    compare: (a, b) => compareStrings(a.name, b.name),
    mono: true,
  }
  const usedBy: Column<FirewallGroup> = {
    label: 'Used by',
    render: (group) => describeUses(usesOf(group).filter((use) => !use.fills)) || 'nothing',
  }
  const description: Column<FirewallGroup> = { label: 'Description', render: (group) => group.description }

  function columnsOf(type: GroupType): Column<FirewallGroup>[] {
    if (type === 'remote-group') {
      return [
        name,
        { label: 'List', render: (group) => group.url, mono: true },
        ...(has(groupPath(type, '*', 'interval'))
          ? [{ label: 'Interval', render: (group: FirewallGroup) => group.interval || 'default' }]
          : []),
        usedBy,
        description,
      ]
    }
    if (isDynamicType(type)) {
      return [
        name,
        { label: 'Addresses', render: (group) => (group.type === 'dynamic-address-group' ? 'IPv4' : 'IPv6') },
        { label: 'Filled by', render: (group) => describeUses(usesOf(group).filter((use) => use.fills)) || 'nothing' },
        usedBy,
        description,
      ]
    }
    return [
      name,
      { label: 'Type', render: (group) => groupTypeTitle(group.type).replace(' group', ''), compare: (a, b) => compareStrings(a.type, b.type) },
      { label: 'Members', render: (group) => describeMembers(group) || 'none', mono: true },
      usedBy,
      description,
    ]
  }

  const sections = SECTIONS.map((section) => ({
    ...section,
    rows: groups.filter(({ type }) => section.types.includes(type)),
  })).filter(({ rows }) => rows.length > 0)

  const addButton = <Button onClick={() => setForm({})}>Add group</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load the groups and what uses them.">
        {sections.map(({ title, types, help, rows }) => (
          <Section
            key={title}
            title={title}
            help={help}
            action={
              hasDynamicGroups &&
              isDynamicType(types[0]) && (
                <LoadButton query={members} label="Show members" error="Failed to load the members." />
              )
            }
          >
            <DataTable
              rows={rows}
              rowKey={(group) => `${group.type} ${group.name}`}
              columns={columnsOf(types[0])}
              badges={(group) => group.queued === 'deleted' && usersOf(group) && <Badge color="red">Still in use</Badge>}
              actions={(group) => {
                const target = `${GROUP_TYPE_LABELS[group.type]} ${group.name}`
                const users = usersOf(group)
                return (
                  <>
                    {group.queued !== 'deleted' && (
                      <RowAction kind="edit" target={target} onClick={() => setForm({ group })} />
                    )}
                    <DeleteAction
                      row={group}
                      path={groupPath(group.type, group.name)}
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
            {isDynamicType(types[0]) && members.data && <DynamicGroupMembers members={members.data.members} />}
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

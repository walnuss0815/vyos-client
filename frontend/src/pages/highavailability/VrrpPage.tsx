import { Badge, Button } from '@mantine/core'
import { useState } from 'react'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import StatusPanel from '../../components/StatusPanel'
import VrrpGroupForm from '../../components/highavailability/VrrpGroupForm'
import VrrpSettings from '../../components/highavailability/VrrpSettings'
import VrrpSyncGroupForm from '../../components/highavailability/VrrpSyncGroupForm'
import { useHasOption } from '../../hooks/useHasOption'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useVRRPStatus } from '../../hooks/useVRRPStatus'
import {
  parseVrrpGroups,
  parseVrrpSettings,
  parseVrrpSyncGroups,
  TRAP_PATH,
  vrrpGroupPath,
  vrrpSyncGroupPath,
  type VrrpAddress,
  type VrrpGroup,
  type VrrpSyncGroup,
} from '../../lib/haVrrpForm'
import { compareNumbers, compareStrings } from '../../lib/sortable'
import type { VRRPGroupStatus } from '../../lib/vyosApi'

const STATE_COLORS: Record<string, string> = { MASTER: 'green', BACKUP: 'blue', FAULT: 'red' }

const statusColumns: Column<VRRPGroupStatus>[] = [
  { label: 'Group', render: (group) => group.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'State', render: (group) => <Badge color={STATE_COLORS[group.state] ?? 'gray'}>{group.state}</Badge> },
  { label: 'Interface', render: (group) => group.interface, mono: true },
  { label: 'VRID', render: (group) => group.vrid },
  { label: 'Priority', render: (group) => group.priority },
  { label: 'Last change', render: (group) => group.lastTransition && `${group.lastTransition} ago` },
]

const groupColumns: Column<VrrpGroup>[] = [
  { label: 'Name', render: (group) => group.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Interface', render: (group) => group.interface, mono: true },
  {
    label: 'VRID',
    render: (group) => group.vrid,
    compare: (a, b) => compareNumbers(Number(a.vrid), Number(b.vrid)),
  },
  { label: 'Priority', render: (group) => group.priority || '100' },
  { label: 'Virtual addresses', render: describeAddresses, mono: true },
  { label: 'Description', render: (group) => group.description },
]

const syncGroupColumns: Column<VrrpSyncGroup>[] = [
  { label: 'Name', render: (group) => group.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Members', render: (group) => group.members.join(', ') || 'none', mono: true },
  { label: 'Health check', render: (group) => describeHealthCheck(group) },
]

function describeAddresses({ addresses, excludedAddresses }: VrrpGroup) {
  const describe = (address: VrrpAddress) => address.address + (address.interface && ` on ${address.interface}`)
  return [...addresses.map(describe), ...excludedAddresses.map((address) => `${describe(address)} (excluded)`)].join(
    ', ',
  )
}

function describeHealthCheck({ healthPing, healthScript }: VrrpSyncGroup) {
  return [healthPing && `ping ${healthPing}`, healthScript].filter(Boolean).join(', ') || 'none'
}

export default function VrrpPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('high-availability')
  const status = useVRRPStatus()
  const [groupForm, setGroupForm] = useState<{ group?: VrrpGroup }>()
  const [syncGroupForm, setSyncGroupForm] = useState<{ syncGroup?: VrrpSyncGroup }>()

  const hasTrapNode = useHasOption(TRAP_PATH, 2026, 5)
  const settings = node((tree) => parseVrrpSettings(tree, hasTrapNode), ['high-availability'])
  const groups = rows(parseVrrpGroups, (group) => vrrpGroupPath(group.name))
  const syncGroups = rows(parseVrrpSyncGroups, (group) => vrrpSyncGroupPath(group.name))

  const addGroup = <Button onClick={() => setGroupForm({})}>Add group</Button>

  const addSyncGroup = <Button onClick={() => setSyncGroupForm({})}>Add sync group</Button>

  return (
    <>
      <StatusPanel
        query={status}
        error="Failed to load the VRRP status."
        notRunning={
          status.data?.length === 0 &&
          (settings.committed.disabled
            ? 'High availability is switched off in the settings below.'
            : 'There is no active group on the router.')
        }
      >
        {(groups) => (
          <DataTable
            rows={groups}
            rowKey={(group) => group.name}
            columns={statusColumns}
            empty="There is no active group on the router."
          />
        )}
      </StatusPanel>

      <LoadState loaded={loaded} isError={isError} error="Failed to load the high availability configuration.">
        <Section title="Groups" action={addGroup}>
          <DataTable
            rows={groups}
            rowKey={(group) => group.name}
            columns={groupColumns}
            badges={(group) => group.disabled && <Badge color="gray">Disabled</Badge>}
            actions={(group) => {
              const target = `VRRP group ${group.name}`
              return (
                <>
                  {group.queued !== 'deleted' && (
                    <RowAction kind="edit" target={target} onClick={() => setGroupForm({ group })} />
                  )}
                  <DeleteAction row={group} path={vrrpGroupPath(group.name)} target={target} />
                </>
              )
            }}
            empty="No VRRP groups yet."
            emptyAction={addGroup}
          />
        </Section>

        <Section
          title="Sync groups"
          help="The groups of a sync group change their state together, so that the same router serves all its networks. Conntrack-sync needs a sync group."
          action={addSyncGroup}
        >
          <DataTable
            rows={syncGroups}
            rowKey={(group) => group.name}
            columns={syncGroupColumns}
            actions={(syncGroup) => {
              const target = `VRRP sync group ${syncGroup.name}`
              return (
                <>
                  {syncGroup.queued !== 'deleted' && (
                    <RowAction kind="edit" target={target} onClick={() => setSyncGroupForm({ syncGroup })} />
                  )}
                  <DeleteAction row={syncGroup} path={vrrpSyncGroupPath(syncGroup.name)} target={target} />
                </>
              )
            }}
            empty="No sync groups yet."
            emptyAction={addSyncGroup}
          />
        </Section>

        <Section title="Settings">
          <VrrpSettings settings={settings} hasTrapNode={hasTrapNode} />
        </Section>
      </LoadState>

      {groupForm && (
        <VrrpGroupForm
          group={groupForm.group}
          groups={groups}
          syncGroups={syncGroups}
          unchecked={settings.disabled}
          onClose={() => setGroupForm(undefined)}
        />
      )}
      {syncGroupForm && (
        <VrrpSyncGroupForm
          syncGroup={syncGroupForm.syncGroup}
          syncGroups={syncGroups}
          groups={groups}
          onClose={() => setSyncGroupForm(undefined)}
        />
      )}
    </>
  )
}

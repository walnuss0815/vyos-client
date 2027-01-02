import { Alert, Badge, Button } from '@mantine/core'
import { useState } from 'react'
import { AreaHelp } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import ServiceSwitch from '../../components/ServiceSwitch'
import StatusPanel from '../../components/StatusPanel'
import VrrpGroupForm from '../../components/highavailability/VrrpGroupForm'
import VrrpSettings from '../../components/highavailability/VrrpSettings'
import VrrpSyncGroupForm from '../../components/highavailability/VrrpSyncGroupForm'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useHasOption } from '../../hooks/useHasOption'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useVRRPStatus } from '../../hooks/useVRRPStatus'
import {
  accessLoss,
  accessThrough,
  parseVrrpGroups,
  parseVrrpSettings,
  parseVrrpSyncGroups,
  TRAP_PATH,
  TUNNEL_NOTE,
  vrrpGroupPath,
  vrrpSyncGroupPath,
  type AccessThrough,
  type VrrpAddress,
  type VrrpGroup,
  type VrrpSyncGroup,
} from '../../lib/haVrrpForm'
import { parseVirtualServers, virtualServerPath } from '../../lib/haVirtualServerForm'
import { compareNumbers, compareStrings } from '../../lib/sortable'
import type { VRRPGroupStatus } from '../../lib/vyosApi'

const NAME = 'High availability'
const HA = ['high-availability']

const STATE_COLORS: Record<string, string> = { MASTER: 'green', BACKUP: 'blue', FAULT: 'red' }

const statusColumns: Column<VRRPGroupStatus>[] = [
  { label: 'Group', render: (group) => group.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  {
    label: 'State',
    render: ({ state }) => (
      <Badge color={STATE_COLORS[state] ?? 'gray'}>{state.charAt(0) + state.slice(1).toLowerCase()}</Badge>
    ),
  },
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
  const { data, rows, node, loaded, isError } = useQueuedConfig('high-availability')
  const status = useVRRPStatus()
  const access = useAccessAddresses()
  const [groupForm, setGroupForm] = useState<{ group?: VrrpGroup }>()
  const [syncGroupForm, setSyncGroupForm] = useState<{ syncGroup?: VrrpSyncGroup }>()

  const hasTrapNode = useHasOption(TRAP_PATH, 2026, 5)
  const settings = node((tree) => parseVrrpSettings(tree, hasTrapNode), ['high-availability'])
  const service = node((tree) => ({ enabled: tree != null, disabled: parseVrrpSettings(tree).disabled }), HA)
  const groups = rows(parseVrrpGroups, (group) => vrrpGroupPath(group.name))
  const syncGroups = rows(parseVrrpSyncGroups, (group) => vrrpSyncGroupPath(group.name))
  const virtualServers = rows(parseVirtualServers, ({ name }) => virtualServerPath(name))
    .filter((server) => server.queued !== 'deleted')
    .map(({ name }) => name)

  const kept = groups.filter((group) => group.queued !== 'deleted')
  const through = (group: VrrpGroup): [string, AccessThrough] => [group.name, accessThrough(group, access.host)]
  const groupLoss = (group: VrrpGroup) => accessLoss([through(group)])
  const allLoss = accessLoss(kept.map(through))
  /** Whether the user can lose access through these groups, but only by a tunnel. */
  const isTunnelled = (groups: VrrpGroup[]) => groups.some((group) => through(group)[1] === 'tunnel')
  const active = kept.filter((group) => !group.disabled).map(({ name }) => name)

  // Only what runs on the router now can cost access.
  const isRunning = service.committed.enabled && !service.committed.disabled
  const running = isRunning ? parseVrrpGroups(data?.data).filter(({ disabled }) => !disabled) : []
  const stopping = running.filter(({ name }) => !kept.some((group) => group.name === name && !group.disabled))

  const addGroup = <Button onClick={() => setGroupForm({})}>Add group</Button>

  const addSyncGroup = <Button onClick={() => setSyncGroupForm({})}>Add sync group</Button>

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the high availability configuration.">
      <AreaHelp text="Lets another router take over if this one fails." />
      <ServiceSwitch
        name={NAME}
        path={HA}
        service={service}
        warning={`All VRRP groups, sync groups and virtual servers are deleted too. Conntrack-sync loses its sync group.${allLoss && ` ${allLoss}`}`}
        pauseWarning={allLoss || undefined}
        note={isTunnelled(running) ? TUNNEL_NOTE : undefined}
        pauseNote={
          active.length + virtualServers.length > 0
            ? [pauseText(active, virtualServers), isTunnelled(running) && TUNNEL_NOTE].filter(Boolean).join(' ')
            : undefined
        }
      >
        {isRunning && (
          <StatusPanel
            query={status}
            error="Failed to load the VRRP status."
            notRunning={status.data?.length === 0 && 'There is no active group on the router.'}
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
        )}

        <Section title="Groups" action={addGroup}>
          {isTunnelled(stopping) && (
            <Alert color="yellow" mb="xs" py="xs">
              {TUNNEL_NOTE}
            </Alert>
          )}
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
                  <DisableAction
                    row={group}
                    path={vrrpGroupPath(group.name)}
                    target={target}
                    warning={groupLoss(group) || undefined}
                  />
                  <DeleteAction
                    row={group}
                    path={vrrpGroupPath(group.name)}
                    target={target}
                    warning={groupLoss(group) || undefined}
                  />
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
      </ServiceSwitch>

      {groupForm && (
        <VrrpGroupForm
          group={groupForm.group}
          groups={groups}
          syncGroups={syncGroups}
          unchecked={settings.disabled}
          host={access.host}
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
    </LoadState>
  )
}

const list = (names: string[]) => new Intl.ListFormat('en').format(names)

/** What stops with the pause, from what there is. */
function pauseText(groups: string[], servers: string[]) {
  const one = (names: string[]) => names.length === 1
  const parts = [
    groups.length > 0 &&
      `The VRRP group${one(groups) ? '' : 's'} ${list(groups)} ${one(groups) ? 'stops' : 'stop'}, so this router no longer takes over${one(groups) ? ' for it' : ''}.`,
    servers.length > 0 &&
      `The virtual server${one(servers) ? '' : 's'} ${list(servers)} ${one(servers) ? 'stops' : 'stop'}${groups.length > 0 ? ' too' : ''}.`,
  ].filter(Boolean)
  return [...parts, groups.length + servers.length === 1 ? 'Its settings stay.' : 'Their settings stay.'].join(' ')
}

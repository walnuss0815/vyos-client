import { Anchor, Badge, Button, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import StatusPanel from '../../components/StatusPanel'
import WanInterfaceForm from '../../components/loadbalancing/WanInterfaceForm'
import WanRuleForm from '../../components/loadbalancing/WanRuleForm'
import WanSettings from '../../components/loadbalancing/WanSettings'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useWANLoadBalanceStatus } from '../../hooks/useWANLoadBalanceStatus'
import { keptEntries } from '../../lib/formFields'
import {
  describeWanCheck,
  parseWanInterfaces,
  parseWanRules,
  parseWanSettings,
  wanInterfacePath,
  wanPath,
  wanProblems,
  wanRulePath,
  type WanInterface,
  type WanMatch,
  type WanRule,
} from '../../lib/loadBalancingWanForm'
import { compareNames } from '../../lib/sortable'
import type { WANInterfaceStatus } from '../../lib/vyosApi'
import { toggleDeletion } from '../../store/pendingChanges'

const statusColumns: Column<WANInterfaceStatus>[] = [
  { label: 'Interface', render: (row) => row.interface, mono: true },
  {
    label: 'State',
    render: ({ active }) => <Badge color={active ? 'green' : 'red'}>{active ? 'Active' : 'Failed'}</Badge>,
  },
  { label: 'Last change', render: (row) => row.lastStatusChange },
  { label: 'Failures', render: (row) => row.failures },
]

const ruleColumns: Column<WanRule>[] = [
  { label: '#', render: (rule) => rule.number, mono: true, fixed: true },
  { label: 'Description', render: (rule) => rule.description },
  { label: 'From', render: (rule) => rule.inboundInterface || 'all', mono: true },
  { label: 'Traffic', render: describeTraffic, mono: true },
  { label: 'WAN interfaces', render: describeInterfaces, mono: true },
]

function describeTraffic({ protocol, source, destination }: WanRule) {
  const from = describeMatch(source)
  const to = describeMatch(destination)
  return [protocol || 'all', from && `from ${from}`, to && `to ${to}`].filter(Boolean).join(' ')
}

function describeMatch({ address, port, addressGroup, networkGroup, domainGroup, portGroup }: WanMatch) {
  const groups = [addressGroup, networkGroup, domainGroup, portGroup].filter(Boolean).map((group) => `grp:${group}`)
  return [address, port && `:${port}`, ...groups].filter(Boolean).join(' ')
}

function describeInterfaces({ exclude, interfaces }: WanRule) {
  if (exclude) return 'not balanced'
  return interfaces.map(({ name, weight }) => name + (weight && ` (weight ${weight})`)).join(', ')
}

export default function WanPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('load-balancing')
  const [interfaceForm, setInterfaceForm] = useState<{ entry?: WanInterface }>()
  const [ruleForm, setRuleForm] = useState<{ rule?: WanRule }>()

  const settings = node(parseWanSettings, wanPath())
  const interfaces = rows(parseWanInterfaces, ({ name }) => wanInterfacePath(name))
  const rules = rows(parseWanRules, ({ number }) => wanRulePath(number))
  const { committed, problems } = node(
    (tree) => ({ isOn: parseWanInterfaces(tree).length > 0, problems: wanProblems(tree) }),
    wanPath(),
  )
  const status = useWANLoadBalanceStatus(committed.isOn)

  const usersOf = (name: string) =>
    keptEntries(rules)
      .filter((rule) => rule.interfaces.some((other) => other.name === name))
      .map((rule) => `rule ${rule.number}`)
      .join(', ')

  const interfaceColumns: Column<WanInterface>[] = [
    { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    { label: 'Next hop', render: ({ nexthop }) => nexthop, mono: true },
    {
      label: 'Health checks',
      render: ({ checks }) => checks.map(describeWanCheck).join('; ') || 'ping the next hop',
      mono: true,
    },
    {
      label: 'Fails / works after',
      render: ({ failureCount, successCount }) => `${failureCount || '1'} / ${successCount || '1'} checks`,
    },
    { label: 'Used by', render: ({ name }) => usersOf(name) || 'nothing' },
  ]

  function deleteWarning(name: string) {
    const users = usersOf(name)
    if (users) return `Still used by ${users}. VyOS rejects the commit until no rule uses the interface.`
  }

  const addInterface = <Button onClick={() => setInterfaceForm({})}>Add WAN interface</Button>

  const addRule = <Button onClick={() => setRuleForm({})}>Add WAN rule</Button>

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the load balancing configuration.">
      <Text size="sm" mb="md">
        Spreads connections over several lines, and leaves out those that fail. To use a second line only when the first
        one fails, a{' '}
        <Anchor component={Link} to="/protocols/failover" inherit>
          failover route
        </Anchor>{' '}
        is simpler.
      </Text>
      <CommitProblems problems={problems}>
        <Button
          variant="default"
          size="compact-xs"
          mt="xs"
          onClick={() => toggleDeletion(settings.queued, wanPath(), 'WAN load balancing')}
        >
          Remove WAN load balancing
        </Button>
      </CommitProblems>
      <StatusPanel
        query={status}
        error="Failed to load the WAN status."
        notRunning={!committed.isOn && 'There are no WAN interfaces on the router.'}
      >
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(row) => row.interface}
            columns={statusColumns}
            empty="No results yet. The first checks take a few seconds."
          />
        )}
      </StatusPanel>

      <Section
        title="Interfaces"
        help="The uplinks. An interface is only used while its health checks succeed."
        action={addInterface}
      >
        <DataTable
          rows={interfaces}
          rowKey={({ name }) => name}
          columns={interfaceColumns}
          badges={({ name, queued }: WanInterface & { queued?: string }) =>
            queued === 'deleted' && usersOf(name) && <Badge color="red">Still in use</Badge>
          }
          actions={(entry) => {
            const target = `WAN interface ${entry.name}`
            return (
              <>
                {entry.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setInterfaceForm({ entry })} />
                )}
                <DeleteAction
                  row={entry}
                  path={wanInterfacePath(entry.name)}
                  target={target}
                  warning={deleteWarning(entry.name)}
                />
              </>
            )
          }}
          empty="No WAN interfaces yet."
          emptyAction={addInterface}
        />
      </Section>

      <Section
        title="Rules"
        help="Which traffic is spread over which interfaces. Everything else uses the normal routing table."
        action={addRule}
      >
        <DataTable
          rows={rules}
          rowKey={({ number }) => number}
          columns={ruleColumns}
          badges={(rule) => (
            <>
              {rule.failover && <Badge color="blue">Failover</Badge>}
              {rule.perPacket && <Badge color="yellow">Per packet</Badge>}
              {rule.limited && <Badge color="gray">Rate limit</Badge>}
            </>
          )}
          actions={(rule) => {
            const target = `WAN rule ${rule.number}`
            return (
              <>
                {rule.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setRuleForm({ rule })} />
                )}
                <DeleteAction row={rule} path={wanRulePath(rule.number)} target={target} />
              </>
            )
          }}
          empty="No WAN rules yet."
          emptyAction={addRule}
        />
      </Section>

      <Section title="Settings">
        <WanSettings settings={settings} />
      </Section>

      {interfaceForm && (
        <WanInterfaceForm
          entry={interfaceForm.entry}
          interfaces={interfaces}
          onClose={() => setInterfaceForm(undefined)}
        />
      )}
      {ruleForm && (
        <WanRuleForm
          rule={ruleForm.rule}
          rules={rules}
          wanInterfaces={keptEntries(interfaces).map(({ name }) => name)}
          onClose={() => setRuleForm(undefined)}
        />
      )}
    </LoadState>
  )
}

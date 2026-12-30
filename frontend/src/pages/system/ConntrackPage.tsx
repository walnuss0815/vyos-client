import { Anchor, Button, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import CheckGroupField from '../../components/CheckGroupField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import Fieldset from '../../components/Fieldset'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import IgnoreRuleForm from '../../components/system/IgnoreRuleForm'
import { Columns, OptionGroup, Risk } from '../../components/system/OptionGroup'
import TimeoutRuleForm from '../../components/system/TimeoutRuleForm'
import { useConnections } from '../../hooks/useConnections'
import { useIsSince } from '../../hooks/useIsSince'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import {
  CONNTRACK_MODULES,
  conntrackPath,
  conntrackSettingsToOps,
  ignoreRulePath,
  ignoresEverything,
  LOG_PROTOCOLS,
  logsEvents,
  parseConntrackSettings,
  parseIgnoreRules,
  parseTimeoutRules,
  readIgnoreRule,
  timeoutRulePath,
  type ConntrackSettings,
  type IgnoreRule,
  type TimeoutRule,
} from '../../lib/conntrackForm'
import { numberError } from '../../lib/fieldChecks'
import { FAMILY_LABELS, FIREWALL_FAMILIES, type FirewallFamily } from '../../lib/firewallTypes'
import { fieldOf, type FormState } from '../../lib/formFields'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import { summarizeConditions, summarizeDestination, summarizeMatch, summarizeSource } from '../../lib/ruleSummary'

/** Fewer than one device can need. */
const TINY_TABLE = 1000

export default function ConntrackPage() {
  const { node, rows, loaded, isError } = useQueuedConfig('system')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <Text size="sm" c="dimmed" mb="md">
        The router remembers each connection. NAT needs that, and so do firewall rules that look at the connection
        state. How long it remembers them is set in{' '}
        <Anchor component={Link} to="/firewall/global-options" inherit>
          Firewall &gt; Global Options
        </Anchor>
        .
      </Text>
      <Settings settings={node(parseConntrackSettings, conntrackPath())} />
      <div className="mt-6">
        <TimeoutRules rules={rows<TimeoutRule>(parseTimeoutRules, timeoutRulePath)} />
        <IgnoreRules rules={rows<IgnoreRule>(parseIgnoreRules, ignoreRulePath)} />
      </div>
    </LoadState>
  )
}

function Settings({ settings }: { settings: QueuedNode<ConntrackSettings> }) {
  return (
    <SettingsForm<ConntrackSettings>
      target="Connection tracking"
      saved={settings}
      committed={settings.committed}
      toOps={conntrackSettingsToOps}
    >
      {(form) => (
        <Stack gap="sm">
          <TableFields {...form} />
          <ModuleFields {...form} />
          <TcpFields {...form} />
          <LogFields {...form} />
        </Stack>
      )}
    </SettingsForm>
  )
}

type Form = FormState<ConntrackSettings>

function TableFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const { data, isError } = useConnections()
  const size = values.tableSize.trim() && Number(values.tableSize)
  const isListed = useIsSince(2026, 2)

  return (
    <Fieldset legend="Table of connections">
      <Stack gap="xs">
        <Text size="sm">
          Connections right now: {data ? data.count.toLocaleString('en') : isError ? 'unknown' : '…'}, also on the{' '}
          <Anchor component={Link} to="/" inherit>
            Dashboard
          </Anchor>
          . Those of one device are in{' '}
          <Anchor component={Link} to="/diagnostics/connections" inherit>
            Diagnostics &gt; Connections
          </Anchor>
          .
        </Text>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Connections at most"
            inputMode="numeric"
            placeholder="262144"
            {...field('tableSize')}
            error={numberError(values.tableSize, 1, 50_000_000)}
            hint="When the table is full, the router drops every new connection. More entries need more memory."
          />
        </SimpleGrid>
        {size && size <= Math.max(data?.count ?? 0, TINY_TABLE) ? (
          <Risk>
            {data && size <= data.count
              ? 'The router has more connections than that right now.'
              : 'A few devices already need more than that.'}{' '}
            It then drops new connections, also those to this app. Use Safe apply for the commit.
          </Risk>
        ) : null}
        <CheckField
          label="Count the traffic of each connection"
          {...field('flowAccounting')}
          hint={`VyOS then knows the packets and bytes of each new connection, but not of those that are already open.${isListed ? ' The command show conntrack table lists them.' : ''}`}
        />
      </Stack>
    </Fieldset>
  )
}

function ModuleFields({ values, update }: Form) {
  return (
    <Fieldset legend="Helpers for protocols">
      <Stack gap="xs">
        <CheckGroupField
          label="Active for"
          options={Object.keys(CONNTRACK_MODULES)}
          labels={CONNTRACK_MODULES}
          value={values.modules}
          onChange={(modules) => update('modules', modules)}
          hint="These protocols agree on further connections or addresses inside the first one. With the helper, the firewall treats those as related, and NAT translates them. Only works at the usual ports, and without encryption."
        />
        {values.modules.includes('sip') && (
          <Risk>
            The helper for SIP often causes trouble with phones, such as calls without sound. Most phones and providers
            work without it.
          </Risk>
        )}
      </Stack>
    </Fieldset>
  )
}

function TcpFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const { hashSize, expectTableSize, halfOpen, loose, maxRetrans } = values
  return (
    <OptionGroup
      legend="TCP and other sizes"
      values={[hashSize, expectTableSize, halfOpen, loose, maxRetrans]}
    >
      <Columns>
        <SelectField
          label="Connections that are already open"
          options={['enable', 'disable']}
          labels={{ enable: 'pick up', disable: "don't pick up" }}
          empty="Default (pick up)"
          {...field('loose')}
          hint="Whether the router tracks a TCP connection whose start it hasn't seen, for example after a restart. The firewall action synproxy needs this off."
        />
        <TextField
          label="Packets without an answer"
          inputMode="numeric"
          placeholder="3"
          {...field('maxRetrans')}
          error={numberError(maxRetrans, 1, 255)}
          hint="After so many repeated TCP packets, the router forgets the connection sooner."
        />
        <TextField
          label="Half-open connections"
          inputMode="numeric"
          placeholder="512"
          {...field('halfOpen')}
          error={numberError(halfOpen, 1, 2_147_483_647)}
          hint="How many TCP connections to a service of the router itself can wait to be completed."
        />
        <TextField
          label="Hash size"
          inputMode="numeric"
          placeholder="65536"
          {...field('hashSize')}
          error={numberError(hashSize, 1024, 50_000_000)}
          hint="How fast the router finds a connection. For a much bigger table, a quarter of its size is a good value."
        />
        <TextField
          label="Expected connections"
          inputMode="numeric"
          placeholder="2048"
          {...field('expectTableSize')}
          error={numberError(expectTableSize, 1, 50_000_000)}
          hint="How many connections can be announced by the helpers at the same time."
        />
      </Columns>
      {loose === 'disable' && (
        <Risk>
          After a restart of the router, open TCP connections are no longer recognised: rules for established
          connections don&apos;t match them, so programs have to connect again.
        </Risk>
      )}
    </OptionGroup>
  )
}

const LOG_EVENTS = [
  { key: 'logNew', label: 'Log new connections' },
  { key: 'logUpdate', label: 'Log changes of their state' },
  { key: 'logDestroy', label: 'Log the end of connections' },
] as const

function LogFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const { logNew, logUpdate, logDestroy, logTimestamp, logLevel, logQueueSize } = values
  const hasEvents = logsEvents(values)
  const hasOptions = !!(logTimestamp || logLevel || logQueueSize)
  return (
    <OptionGroup
      legend="Log connections"
      values={[logNew, logUpdate, logDestroy, logTimestamp, logLevel, logQueueSize]}
    >
      <Text size="xs" c="dimmed">
        The lines are in the system log, see{' '}
        <Anchor component={Link} to="/logs" inherit>
          Logs
        </Anchor>
        . To log only certain traffic, use a firewall rule instead.
      </Text>
      {LOG_EVENTS.map(({ key, label }) => (
        <CheckGroupField
          key={key}
          label={label}
          options={Object.keys(LOG_PROTOCOLS)}
          labels={LOG_PROTOCOLS}
          {...field(key)}
        />
      ))}
      {hasEvents && (
        <Risk>
          Each of these events is a line in the log. Even a small network causes thousands of them in an hour, which
          push out other messages. They also show who connected to what.
        </Risk>
      )}
      {hasOptions && !hasEvents && <Risk>VyOS logs nothing until you choose an event.</Risk>}
      {(hasEvents || hasOptions) && (
        <>
          <CheckField label="Add start, end and duration" {...field('logTimestamp')} />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Detail"
              options={['info', 'debug']}
              empty="Default (info)"
              {...field('logLevel')}
              hint="debug writes much more for each event. Only for the search for errors."
            />
            <TextField
              label="Waiting events"
              inputMode="numeric"
              placeholder="automatic"
              {...field('logQueueSize')}
              error={numberError(logQueueSize, 1, 2_147_483_647)}
              hint="How many events can wait to be written. When there are more, some are lost."
            />
          </SimpleGrid>
        </>
      )}
    </OptionGroup>
  )
}

/** Both IP versions have rules with numbers of their own. */
function AddButtons({ noun, onAdd }: { noun: string; onAdd: (family: FirewallFamily) => void }) {
  return (
    <Group gap="xs">
      {FIREWALL_FAMILIES.map((family) => (
        <Button key={family} onClick={() => onAdd(family)}>
          Add {FAMILY_LABELS[family]} {noun}
        </Button>
      ))}
    </Group>
  )
}

const byFamily: Column<{ family: FirewallFamily; number: string }>[] = [
  { label: 'IP', render: ({ family }) => FAMILY_LABELS[family], fixed: true },
  { label: '#', render: ({ number }) => number, mono: true, fixed: true },
]
const ruleKey = ({ family, number }: { family: string; number: string }) => `${family} ${number}`

const describeTimeouts = (rule: TimeoutRule) =>
  (rule.tcp
    ? [
        ['open', rule.tcpEstablished],
        ['first packet sent', rule.tcpSynSent],
        ['first packet answered', rule.tcpSynRecv],
        ['fin-wait', rule.tcpFinWait],
        ['close-wait', rule.tcpCloseWait],
        ['last-ack', rule.tcpLastAck],
        ['time-wait', rule.tcpTimeWait],
        ['reset', rule.tcpClose],
      ]
    : [
        ['both directions', rule.udpReplied],
        ['other', rule.udpUnreplied],
      ]
  )
    .filter(([, seconds]) => seconds)
    .map(([label, seconds]) => `${label} ${seconds} s`)
    .join(', ')

const timeoutColumns: Column<TimeoutRule>[] = [
  ...byFamily,
  { label: 'Source', render: ({ source }) => summarizeMatch({ ...source, other: false }), mono: true },
  { label: 'Destination', render: ({ destination }) => summarizeMatch({ ...destination, other: false }), mono: true },
  { label: 'From', render: ({ inboundInterface }) => inboundInterface, mono: true },
  { label: 'Protocol', render: ({ tcp }) => (tcp ? 'TCP' : 'UDP') },
  { label: 'Timeouts', render: describeTimeouts },
  { label: 'Description', render: ({ description }) => description },
]

function TimeoutRules({ rules }: { rules: Queued<TimeoutRule>[] }) {
  const hasEffect = useIsSince(2026, 3)
  const [form, setForm] = useState<{ family: FirewallFamily; rule?: TimeoutRule }>()

  return (
    <Section
      title="Timeouts for certain connections"
      help="How long the router remembers a connection without traffic, instead of the timeouts in Firewall > Global Options. The first rule that matches counts, and only for new connections."
      action={<AddButtons noun="timeout rule" onAdd={(family) => setForm({ family })} />}
    >
      {!hasEffect && (
        <Text size="sm" c="dimmed" mb="xs">
          This version of VyOS accepts these rules, but they have no effect. Only the timeouts in Firewall &gt; Global
          Options work.
        </Text>
      )}
      <DataTable
        rows={rules}
        rowKey={ruleKey}
        columns={timeoutColumns}
        actions={(rule) => {
          const target = `${FAMILY_LABELS[rule.family]} timeout rule ${rule.number}`
          return (
            <>
              {rule.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ family: rule.family, rule })} />}
              <DeleteAction row={rule} path={timeoutRulePath(rule)} target={target} />
            </>
          )
        }}
        empty="No timeout rules yet."
      />
      {form && (
        <TimeoutRuleForm
          {...form}
          rules={rules.filter(({ family }) => family === form.family)}
          onClose={() => setForm(undefined)}
        />
      )}
    </Section>
  )
}

const ignoreColumns: Column<IgnoreRule>[] = [
  ...byFamily,
  { label: 'Source', render: summarizeSource, mono: true },
  { label: 'Destination', render: summarizeDestination, mono: true },
  { label: 'From', render: (rule) => readIgnoreRule(rule).interfaceName, mono: true },
  { label: 'Protocol', render: ({ protocol }) => protocol },
  { label: 'Other conditions', render: summarizeConditions },
  { label: 'Description', render: ({ description }) => description },
]

function IgnoreRules({ rules }: { rules: Queued<IgnoreRule>[] }) {
  const [form, setForm] = useState<{ family: FirewallFamily; rule?: IgnoreRule }>()
  const matchesAll = rules.filter((rule) => rule.queued !== 'deleted' && ignoresEverything(readIgnoreRule(rule)))

  return (
    <Section
      title="Traffic that isn't tracked"
      help="For very much traffic that needs neither NAT nor connection states, such as that of a busy DNS server."
      action={<AddButtons noun="exception" onAdd={(family) => setForm({ family })} />}
    >
      <Text size="sm" c="dimmed" mb="xs">
        VyOS recommends another place for new exceptions: a rule with the action notrack in the raw ruleset
        prerouting, for{' '}
        <Anchor component={Link} to="/firewall/rulesets/ipv4/raw/prerouting" inherit>
          IPv4
        </Anchor>{' '}
        or{' '}
        <Anchor component={Link} to="/firewall/rulesets/ipv6/raw/prerouting" inherit>
          IPv6
        </Anchor>
        . The rules here keep working.
      </Text>
      {matchesAll.map((rule) => (
        <div key={ruleKey(rule)} className="mb-2">
          <Risk>
            {FAMILY_LABELS[rule.family]} exception {rule.number} matches everything: NAT and rules for connection states
            don&apos;t work.
          </Risk>
        </div>
      ))}
      <DataTable
        rows={rules}
        rowKey={ruleKey}
        columns={ignoreColumns}
        actions={(rule) => {
          const target = `${FAMILY_LABELS[rule.family]} exception ${rule.number}`
          return (
            <>
              {rule.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ family: rule.family, rule })} />}
              <DeleteAction row={rule} path={ignoreRulePath(rule)} target={target} />
            </>
          )
        }}
        empty="No exceptions yet."
      />
      {form && (
        <IgnoreRuleForm
          {...form}
          rules={rules.filter(({ family }) => family === form.family)}
          onClose={() => setForm(undefined)}
        />
      )}
    </Section>
  )
}

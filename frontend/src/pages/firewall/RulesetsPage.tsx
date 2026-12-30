import { Anchor, Button, Fieldset, Group, NativeSelect, Stack, Text } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import RulesetFields from '../../components/firewall/RulesetFields'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import Section from '../../components/Section'
import TextField from '../../components/TextField'
import { useFirewallConfig } from '../../hooks/useFirewallConfig'
import { useOps } from '../../hooks/useOps'
import { newNameError } from '../../lib/fieldChecks'
import { firewallNameError, rulesetPath, rulesetTitle } from '../../lib/firewallParse'
import {
  describeDefault,
  rulesetDeleteWarning,
  rulesetSettings,
  rulesetToOps,
  rulesetUsers,
  type RulesetSettings,
} from '../../lib/firewallRulesetForm'
import { FAMILY_LABELS, FIREWALL_FAMILIES, type FirewallRuleset, type RuleFamily } from '../../lib/firewallTypes'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const nameColumn: Column<FirewallRuleset> = {
  label: 'Name',
  render: ({ family, kind, id }) => (
    <Anchor component={Link} to={`/firewall/rulesets/${family}/${kind}/${encodeURIComponent(id)}`} inherit>
      {id}
    </Anchor>
  ),
  mono: true,
}

const familyColumn: Column<FirewallRuleset> = { label: 'Family', render: ({ family }) => FAMILY_LABELS[family] }

const columns: Column<FirewallRuleset>[] = [
  { label: 'Default action', render: describeDefault },
  { label: 'Rules', render: ({ rules }) => rules.length },
  { label: 'Description', render: ({ description }) => description },
]

const rowKey = ({ family, kind, id }: FirewallRuleset) => `${family} ${kind} ${id}`

const RAW_TRAFFIC: Record<string, string> = {
  prerouting: 'all that comes in',
  output: 'what the router itself sends',
}
const BRIDGE_TRAFFIC: Record<string, string> = {
  forward: 'between the ports',
  input: 'to the router and other networks',
  output: 'from the router and other networks',
  prerouting: 'all that comes in',
}

const isUsed = ({ kind, rules, defaultAction, defaultLog, description, queued }: Queued<FirewallRuleset>) =>
  kind === 'custom' || !!queued || rules.length > 0 || !!defaultAction || defaultLog || !!description

export default function RulesetsPage() {
  const { rulesets, after, loaded, isError } = useFirewallConfig()
  const [adding, setAdding] = useState<'ruleset' | 'bridge ruleset'>()

  const bridge = rulesets.filter(({ family }) => family === 'bridge')
  const custom = rulesets.filter(({ family, kind }) => kind === 'custom' && family !== 'bridge')
  const addButton = <Button onClick={() => setAdding('ruleset')}>Add ruleset</Button>

  function deleteAction(ruleset: Queued<FirewallRuleset>) {
    if (ruleset.kind !== 'custom') return
    const users = rulesetUsers(after, ruleset)
    return (
      <DeleteAction
        row={ruleset}
        path={rulesetPath(ruleset)}
        target={rulesetTitle(ruleset)}
        warning={rulesetDeleteWarning(ruleset, users)}
        warnNew={users.length > 0}
      />
    )
  }

  return (
    <>
      <LoadState loaded={loaded} isError={isError} error="Failed to load firewall configuration.">
        <Section
          title="Base rulesets"
          help="They see all traffic: forward what passes through the router, input what is for the router itself, and output what comes from it."
        >
          <DataTable
            rows={rulesets.filter(({ family, kind }) => kind === 'base' && family !== 'bridge')}
            rowKey={rowKey}
            columns={[nameColumn, familyColumn, ...columns]}
            empty=""
          />
        </Section>
        <Section
          title="Custom rulesets"
          help="They only see the traffic that is sent to them: between two zones, or by a rule with the action jump."
          action={addButton}
        >
          <DataTable
            rows={custom}
            rowKey={rowKey}
            columns={[{ ...nameColumn, compare: (a, b) => compareStrings(a.id, b.id) }, familyColumn, ...columns]}
            actions={deleteAction}
            empty="No custom rulesets yet."
            emptyAction={addButton}
          />
        </Section>
        <Section title="Special cases">
          <Stack gap="md">
            <RareRulesets
              legend="Raw rulesets"
              rulesets={rulesets.filter(({ kind }) => kind === 'raw')}
              columns={[
                nameColumn,
                familyColumn,
                { label: 'Traffic', render: ({ id }) => RAW_TRAFFIC[id] },
                ...columns,
              ]}
            >
              They apply before connection tracking and NAT: to drop unwanted traffic early, or to leave traffic
              untracked (notrack).
            </RareRulesets>
            <RareRulesets
              legend="Bridge rulesets"
              rulesets={bridge}
              columns={[
                nameColumn,
                { label: 'Traffic', render: ({ id, kind }) => (kind === 'custom' ? 'what a rule sends there' : BRIDGE_TRAFFIC[id]) },
                ...columns,
              ]}
              actions={deleteAction}
              action={<Button onClick={() => setAdding('bridge ruleset')}>Add bridge ruleset</Button>}
            >
              They filter between the ports of a bridge, also by MAC address and VLAN. If the IPv4 and IPv6 rulesets
              above should apply there instead, turn that on in{' '}
              <Anchor component={Link} to="/firewall/global-options" inherit>
                Global Options
              </Anchor>
              .
            </RareRulesets>
          </Stack>
        </Section>
      </LoadState>

      {adding && (
        <AddRuleset
          noun={adding}
          rulesets={adding === 'ruleset' ? custom : bridge.filter(({ kind }) => kind === 'custom')}
          onClose={() => setAdding(undefined)}
        />
      )}
    </>
  )
}

interface RareRulesetsProps {
  legend: string
  rulesets: Queued<FirewallRuleset>[]
  columns: Column<FirewallRuleset>[]
  actions?: (ruleset: Queued<FirewallRuleset>) => ReactNode
  action?: ReactNode
  /** What they are for. */
  children: ReactNode
}

/** Rulesets that most routers don't need, folded while there are none. */
function RareRulesets({ legend, rulesets, columns, actions, action, children }: RareRulesetsProps) {
  const empty = !rulesets.some(isUsed)
  return (
    // The first of them unfolds the group.
    <OptionalFieldset key={String(empty)} legend={legend} empty={empty} folded={children}>
      <Group justify="space-between" align="flex-start" gap="xs" mb="xs">
        <Text size="xs" c="dimmed" className="min-w-60 flex-1">
          {children}
        </Text>
        {action}
      </Group>
      <DataTable embedded rows={rulesets} rowKey={rowKey} columns={columns} actions={actions} empty="" />
    </OptionalFieldset>
  )
}

interface AddRulesetProps {
  noun: 'ruleset' | 'bridge ruleset'
  /** All custom ones of this kind. */
  rulesets: Queued<FirewallRuleset>[]
  onClose: () => void
}

function AddRuleset({ noun, rulesets, onClose }: AddRulesetProps) {
  const isBridge = noun === 'bridge ruleset'
  const [family, setFamily] = useState<RuleFamily>(isBridge ? 'bridge' : 'ipv4')
  const [nameInput, setNameInput] = useState('')
  const [values, setValues] = useState<RulesetSettings>({ ...rulesetSettings(undefined), defaultAction: 'drop' })

  const id = nameInput.trim()
  const ref = { id, kind: 'custom', family } as const
  const { ops, hasField } = useOps(
    () => rulesetToOps(ref, undefined, values),
    (clean) => setValues((v) => clean(v)),
  )

  function nameError() {
    const sameFamily = rulesets.filter((other) => other.family === family).map((other) => ({ ...other, name: other.id }))
    return newNameError(id, sameFamily) ?? firewallNameError(id)
  }

  return (
    <FormDrawer
      title={`Add ${noun}`}
      dirty={id !== '' || values.description !== ''}
      onSubmit={() =>
        // Without any option, only the bare node creates the ruleset.
        queueChanges(ops.length > 0 ? ops : [{ op: 'set', path: rulesetPath(ref) }], {
          kind: 'new',
          text: rulesetTitle(ref),
        })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <Fieldset legend="General">
            <Stack gap="xs">
              <TextField
                label="Name"
                required
                data-autofocus
                placeholder={isBridge ? 'CAMERAS' : family === 'ipv6' ? 'WAN-LAN-v6' : 'WAN-LAN-v4'}
                value={nameInput}
                onChange={setNameInput}
                error={(submitted || id) && nameError()}
              />
              {!isBridge && (
                <NativeSelect
                  label="Family"
                  value={family}
                  onChange={(e) => setFamily(e.target.value as RuleFamily)}
                  data={FIREWALL_FAMILIES.map((value) => ({ value, label: FAMILY_LABELS[value] }))}
                />
              )}
              <RulesetFields
                rulesetRef={ref}
                values={values}
                update={(key, value) => setValues((v) => ({ ...v, [key]: value }))}
                submitted={submitted}
                hasField={hasField}
              />
            </Stack>
          </Fieldset>
          <Text size="xs" c="dimmed">
            You add its rules on the page of the ruleset, also before you commit it.
          </Text>
        </Stack>
      )}
    </FormDrawer>
  )
}

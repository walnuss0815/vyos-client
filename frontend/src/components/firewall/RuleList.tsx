import { Alert, Badge, Button, Group, Text } from '@mantine/core'
import IconGripVertical from '@tabler/icons-react/icons/IconGripVertical'
import { useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { hitsColumn, useRuleHits } from '../../hooks/useRuleHits'
import { child } from '../../lib/configTree'
import { parseRules, parseRulesets, rulePath, rulesetPath, rulesetTitle, type RulesetRef } from '../../lib/firewallParse'
import { isMoveQueued, reorderRuleOps, ruleAbilities } from '../../lib/firewallRuleForm'
import { defaultActionOf } from '../../lib/firewallRulesetForm'
import type { FirewallRule } from '../../lib/firewallTypes'
import { MASK_PLACEHOLDER } from '../../lib/masking'
import { startsWith, type Queued } from '../../lib/queuedRows'
import { summarizeConditions, summarizeDestination, summarizeEffects, summarizeSource } from '../../lib/ruleSummary'
import { getFirewallHits } from '../../lib/vyosApi'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import RowAction from '../RowAction'
import { HitsButton, HitsNote } from '../RuleHits'
import Section from '../Section'
import RuleForm from './RuleForm'

const ACTION_COLORS: Record<string, string> = { accept: 'green', drop: 'red', reject: 'red', jump: 'blue', route: 'blue' }

const actionColumn = (describeTarget: RuleListProps['describeTarget']): Column<FirewallRule> => ({
  label: 'Action',
  render: (rule) => {
    const effects = summarizeEffects(rule)
    const target = describeTarget?.(rule)
    const action = rule.action ?? (describeTarget ? (target ? 'route' : 'continue') : 'none')
    return (
      <>
        <Badge color={ACTION_COLORS[action] ?? 'gray'} miw="max-content">
          {action}
        </Badge>
        {rule.jumpTarget && (
          <Text span size="xs" ff="monospace">
            {rule.jumpTarget}
          </Text>
        )}
        {target}
        {effects && (
          <Text span size="xs" c="dimmed" ff="text">
            {effects}
          </Text>
        )}
      </>
    )
  },
})

const columns: Column<FirewallRule>[] = [
  { label: 'Description', render: (rule) => rule.description },
  { label: 'Protocol', render: (rule) => rule.protocol ?? 'all', mono: true },
  { label: 'Source', render: summarizeSource, mono: true },
  { label: 'Destination', render: summarizeDestination, mono: true },
  { label: 'Conditions', render: summarizeConditions },
]

interface RuleListProps {
  rulesetRef: RulesetRef
  /** Whether the whole ruleset is queued for deletion. */
  deleted: boolean
  /** Warnings if changing or deleting a rule can cut off the access to this app. */
  lockout?: { edit: string; delete: string }
  /** For policy routes: where a rule sends the traffic, if anywhere. */
  describeTarget?: (rule: FirewallRule) => ReactNode
}

/** The rules of a ruleset or a policy route in the order VyOS checks them. */
export default function RuleList({ rulesetRef, deleted, lockout, describeTarget }: RuleListProps) {
  const { rows, node, isFetching } = useQueuedConfig(rulesetPath(rulesetRef)[0])
  const hits = useRuleHits(['firewall-hits'], getFirewallHits)
  const changes = usePendingChangesStore((s) => s.changes)
  const [form, setForm] = useState<{ rule?: FirewallRule }>()
  const [moveError, setMoveError] = useState<string>()
  const [dragged, setDragged] = useState<number>()
  const [target, setTarget] = useState<number>()
  const notice = useRef<HTMLDivElement>(null)

  const { family, kind, id } = rulesetRef
  const name = rulesetTitle(rulesetRef)
  const { rules, ruleset, committed } = useMemo(() => {
    const ref = { family, kind, id }
    const find = (firewall: unknown) =>
      parseRulesets(firewall).find((other) => other.family === family && other.kind === kind && other.id === id)
    return {
      rules: rows(
        (config) => parseRules(family, rulesetPath(ref).slice(1).reduce(child, config)),
        (rule) => rulePath(ref, rule.number),
      ),
      ...node(
        (firewall) => ({
          ruleset: find(firewall),
          hasStatePolicy: child(child(firewall, 'global-options'), 'state-policy') !== undefined,
        }),
        rulesetPath(ref),
      ),
    }
  }, [rows, node, family, kind, id])

  // A moved rule gets a new number, which would look like a deleted and a new
  // rule.
  const moved = isMoveQueued(rulesetRef, changes)
  const shown = moved
    ? rules
        .filter((rule) => rule.queued !== 'deleted')
        .map((rule): Queued<FirewallRule> => (rule.queued ? { ...rule, queued: 'changed' } : rule))
    : rules
  const indexes = new Map(shown.map((rule, index) => [rule.number, index]))
  const indexOf = (rule: FirewallRule) => indexes.get(rule.number) ?? 0

  // VyOS only counts for what is committed. There is no ruleset for a policy
  // route: VyOS counts its hits, but looks for them in the wrong place.
  const canCount = committed.ruleset !== undefined && !deleted
  const showsHits = canCount && !moved && hits.data !== undefined
  const rulesetHits = showsHits ? hits.data?.rulesets[rulesetPath(rulesetRef).slice(1).join(' ')] : undefined
  const showsDefault =
    rulesetHits?.default &&
    ruleset &&
    committed.ruleset &&
    defaultActionOf(ruleset) === defaultActionOf(committed.ruleset) &&
    ruleset.defaultJumpTarget === committed.ruleset.defaultJumpTarget
  const defaultRow: FirewallRule[] = showsDefault
    ? [
        {
          family,
          number: 'default',
          action: defaultActionOf(ruleset),
          jumpTarget: ruleset.defaultJumpTarget,
          disabled: false,
          raw: ruleset.defaultLog ? { log: {} } : {},
        },
      ]
    : []

  const isEdited = changes.some((change) => startsWith(change.op.path, rulesetPath(rulesetRef, 'rule')))
  // After a commit, the old numbers are shown until the new ones are loaded.
  const canMove = !isEdited && !isFetching && !deleted

  function move(from: number, to: number) {
    if (!canMove) return
    const ops = reorderRuleOps(rulesetRef, shown, from, to)
    if (ops.length === 0) return
    if (ops.some((op) => op.value === MASK_PLACEHOLDER)) {
      setMoveError('A rule with a hidden value, such as a key, would have to be written again. Move it on the command line.')
      return
    }
    setMoveError(undefined)
    flushSync(() =>
      queueChanges(ops, { kind: 'changed', text: `order of ${name}: rule ${shown[from].number} moved` }),
    )
    // The button that had the focus is gone or locked now.
    notice.current?.focus()
  }

  const rowProps = (index: number) => ({
    onDragOver: (e: DragEvent) => {
      if (dragged === undefined || index >= shown.length) return
      e.preventDefault()
      setTarget(index)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      if (dragged !== undefined) move(dragged, index)
      endDrag()
    },
    style:
      dragged !== undefined && target === index && dragged !== index
        ? { [dragged < index ? 'borderBottom' : 'borderTop']: '2px solid var(--mantine-primary-color-filled)' }
        : undefined,
  })

  function endDrag() {
    setDragged(undefined)
    setTarget(undefined)
  }

  const numberColumn: Column<FirewallRule> = {
    label: '#',
    fixed: true,
    mono: true,
    render: (rule) => (
      <Group gap={2} wrap="nowrap">
        {canMove && shown.length > 1 && rule.number !== 'default' && (
          <span
            draggable
            aria-hidden
            title="Drag to move"
            className="cursor-grab"
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', rule.number)
              const row = e.currentTarget.closest('tr')
              if (row) e.dataTransfer.setDragImage(row, 0, 0)
              setDragged(indexOf(rule))
            }}
            onDragEnd={endDrag}
          >
            <IconGripVertical size={14} />
          </span>
        )}
        {rule.number}
      </Group>
    ),
  }

  const shownColumns: Column<FirewallRule>[] = [numberColumn, actionColumn(describeTarget), ...columns]
  if (rulesetHits) shownColumns.push(hitsColumn(rulesetHits))

  const addButton = (
    <Button disabled={moved} onClick={() => setForm({})}>
      Add rule
    </Button>
  )

  return (
    <Section
      title="Rules"
      help={`They are checked from top to bottom, and ${kind === 'policy' ? 'end with the first match that has an action or a routing table' : 'the first match decides'}. Drag a rule by its handle or use the arrows to move it: it gets a new number.${
        kind === 'custom' ? ' Its hits are the sum for everything that uses this ruleset.' : ''
      }`}
      action={
        <Group gap="xs">
          {canCount && <HitsButton query={hits} disabled={moved} />}
          {addButton}
        </Group>
      }
    >
      {moved && (
        <Alert ref={notice} tabIndex={-1} color="yellow" mb="xs" py="xs">
          The order of the rules has changed. Commit or discard that before you add, edit, delete or move rules.
        </Alert>
      )}
      {!moved && isEdited && shown.length > 1 && (
        <Text size="xs" c="dimmed" mb="xs">
          Commit or discard the queued rule changes before you move rules.
        </Text>
      )}
      {moveError && (
        <Alert color="red" mb="xs" py="xs">
          {moveError}
        </Alert>
      )}
      <DataTable
        rows={[...shown, ...defaultRow]}
        rowKey={(rule) => rule.number}
        columns={shownColumns}
        badges={(rule) => rule.disabled && <Badge color="gray">Disabled</Badge>}
        rowProps={rowProps}
        actions={(rule) => {
          if (rule.number === 'default') return
          const index = indexOf(rule)
          const target = `${name} rule ${rule.number}`
          return (
            <>
              {shown.length > 1 && (
                <>
                  <RowAction
                    kind="up"
                    target={target}
                    disabled={!canMove || index === 0}
                    onClick={() => move(index, index - 1)}
                  />
                  <RowAction
                    kind="down"
                    target={target}
                    disabled={!canMove || index === shown.length - 1}
                    onClick={() => move(index, index + 1)}
                  />
                </>
              )}
              {rule.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} disabled={moved} onClick={() => setForm({ rule })} />
              )}
              <DeleteAction
                row={rule}
                path={rulePath(rulesetRef, rule.number)}
                target={target}
                disabled={moved}
                warning={lockout?.delete}
              />
            </>
          )
        }}
        empty={`No rules yet. ${kind === 'policy' ? 'All traffic takes the normal route.' : 'The default action applies to all traffic.'}`}
        emptyAction={addButton}
      />
      {showsHits && (
        <HitsNote hits={rulesetHits}>
          Counted since the last firewall change.
          {committed.hasStatePolicy &&
            !ruleAbilities(rulesetRef).isRaw &&
            ' Traffic that the connection states in Global Options already accept or drop is not included.'}
        </HitsNote>
      )}

      {form && (
        <RuleForm
          rulesetRef={rulesetRef}
          rule={form.rule}
          rules={rules}
          warning={lockout?.edit}
          onClose={() => setForm(undefined)}
        />
      )}
    </Section>
  )
}

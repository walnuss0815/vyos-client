import { Alert, Badge, Button, Stack, Text } from '@mantine/core'
import { useRef, useState, type ComponentType } from 'react'
import { flushSync } from 'react-dom'
import { usePolicyUses } from '../../hooks/usePolicyUses'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { descriptionError, newNameError } from '../../lib/fieldChecks'
import { keptEntries } from '../../lib/formFields'
import { policyEntryToOps } from '../../lib/policyListForm'
import {
  parsePolicyEntries,
  parsePolicyRules,
  policyPath,
  policyRulePath,
  type PolicyEntry,
  type PolicyNode,
  type PolicyRule,
} from '../../lib/policyParse'
import { startsWith, type Queued } from '../../lib/queuedRows'
import { isRuleMoveQueued, moveRuleOps, renumberedRows } from '../../lib/ruleOrder'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { AreaAction } from '../AreaLayout'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import EntryCards from '../EntryCards'
import FormDrawer from '../FormDrawer'
import RowAction from '../RowAction'
import Section from '../Section'
import TextField from '../TextField'

/** A rule with everything below its node. */
type RawRule<R> = R & PolicyRule & { raw: unknown }

const MAX_RULE_NUMBER = 65535

export interface PolicyRuleFormProps<R> {
  node: PolicyNode
  /** What the list is, such as "route map". */
  kind: string
  /** The name of the list. */
  list: string
  /** undefined = adding a new rule. */
  rule?: RawRule<R>
  /** All rules of the list. */
  rules: Queued<PolicyRule>[]
  onClose: () => void
}

interface PolicySectionProps<R> {
  node: PolicyNode
  /** What a list is, such as "route map". */
  kind: string
  /** Left out if it is the page's only section. */
  title?: string
  help?: string
  parseRule: (rule: unknown) => R
  /** The columns between a rule's number and its description. `rules` are
   * those of the same list. */
  columns: Column<R & PolicyRule>[] | ((rules: Queued<R & PolicyRule>[]) => Column<R & PolicyRule>[])
  /** Why the rules of a list can't be moved, if so. */
  checkMove?: (rules: (R & PolicyRule)[]) => string | undefined
  /** What is wrong with the name of a new list, if anything. */
  checkName: (name: string) => string | undefined
  /** If the lists have numbers, what one with this number does. */
  describeNumber?: (number: string) => string | undefined
  /** A word for the card of a list with this number, such as "Standard". */
  numberBadge?: (number: string) => string
  RuleForm: ComponentType<PolicyRuleFormProps<R>>
}

/** The lists or route maps of one kind, with their rules. */
export default function PolicySection<R extends { action: string; description: string }>({
  node,
  kind,
  title,
  help,
  parseRule,
  columns,
  checkMove,
  checkName,
  describeNumber,
  numberBadge,
  RuleForm,
}: PolicySectionProps<R>) {
  const { rows, lockReason } = useQueuedConfig('policy')
  const uses = usePolicyUses(node)
  const [entryForm, setEntryForm] = useState<{ entry?: PolicyEntry }>()
  const [ruleForm, setRuleForm] = useState<{ list: string; rule?: RawRule<R> }>()

  const entries = rows(
    (policy) => parsePolicyEntries(policy, node),
    (entry) => policyPath(node, entry.name),
  )
  const rules = rows(
    (policy) => parsePolicyRules(policy, node, (rule) => ({ ...parseRule(rule), raw: rule })),
    (rule) => policyRulePath(node, rule),
  )
  const rulesOf = (list: string) => rules.filter((rule) => rule.list === list)
  const changes = usePendingChangesStore((s) => s.changes)

  const addButton = <Button onClick={() => setEntryForm({})}>Add {kind}</Button>
  const cards = (
    <EntryCards
      entries={entries}
      anchor={node}
      name={(entry) => entry.name}
      kind={kind}
      badges={(entry) => numberBadge && <Badge color="gray">{numberBadge(entry.name)}</Badge>}
      details={(entry) => entry.description}
      rowName="rule"
      rowCount={(entry) => keptEntries(rulesOf(entry.name)).length}
      isLocked={(entry) => lockReason !== undefined || isRuleMoveQueued([...policyPath(node, entry.name), 'rule'], changes)}
      onAddRow={(entry) => setRuleForm({ list: entry.name })}
      actions={(entry) => {
        const target = `${kind} ${entry.name}`
        return (
          <>
            {entry.queued !== 'deleted' && (
              <RowAction kind="edit" target={target} onClick={() => setEntryForm({ entry })} />
            )}
            <DeleteAction
              row={entry}
              path={policyPath(node, entry.name)}
              target={target}
              warning={uses.warning(entry.name)}
              warnNew
              disabled={uses.loading}
            />
          </>
        )
      }}
      table={(entry) => (
        <RuleTable
          node={node}
          target={`${kind} ${entry.name}`}
          list={entry.name}
          rules={rulesOf(entry.name)}
          columns={columns}
          checkMove={checkMove}
          onEdit={(rule) => setRuleForm({ list: entry.name, rule })}
        />
      )}
      empty={`No ${kind}s yet.`}
      emptyAction={addButton}
    />
  )

  return (
    <>
      {title ? (
        <Section title={title} help={help} action={addButton}>
          {cards}
        </Section>
      ) : (
        <>
          <AreaAction>{addButton}</AreaAction>
          {cards}
        </>
      )}
      {entryForm && (
        <EntryForm
          node={node}
          kind={kind}
          entry={entryForm.entry}
          entries={entries}
          checkName={checkName}
          describeNumber={describeNumber}
          onClose={() => setEntryForm(undefined)}
        />
      )}
      {ruleForm && (
        <RuleForm
          node={node}
          kind={kind}
          {...ruleForm}
          rules={rulesOf(ruleForm.list)}
          onClose={() => setRuleForm(undefined)}
        />
      )}
    </>
  )
}

interface RuleTableProps<R> extends Pick<PolicySectionProps<R>, 'node' | 'columns' | 'checkMove'> {
  /** What the list is, such as "route map EXPORT". */
  target: string
  list: string
  rules: Queued<RawRule<R>>[]
  onEdit: (rule: RawRule<R>) => void
}

function RuleTable<R extends { action: string; description: string }>({
  node,
  target: listTarget,
  list,
  rules,
  columns,
  checkMove,
  onEdit,
}: RuleTableProps<R>) {
  const { lockReason, isFetching } = useQueuedConfig('policy')
  const changes = usePendingChangesStore((s) => s.changes)
  const notice = useRef<HTMLDivElement>(null)
  const [moveRefused, setMoveRefused] = useState(false)

  const path = [...policyPath(node, list), 'rule']
  // A moved rule gets a new number, which would look like a deleted and a new
  // rule.
  const moved = isRuleMoveQueued(path, changes)
  const shown = moved ? renumberedRows(rules) : rules
  const locked = moved || lockReason !== undefined
  const moveError = moveRefused ? checkMove?.(shown) : undefined
  if (moveRefused && !moveError) setMoveRefused(false)
  // After a commit, the old numbers are shown until the new ones are loaded.
  const canMove = !locked && !isFetching && !changes.some((change) => startsWith(change.op.path, path))

  function move(from: number, to: number) {
    if (checkMove?.(shown)) return setMoveRefused(true)
    const ops = moveRuleOps(path, shown, from, to, MAX_RULE_NUMBER)
    flushSync(() =>
      queueChanges(ops, { kind: 'changed', text: `order of ${listTarget}: rule ${shown[from].number} moved` }),
    )
    // The button that had the focus is locked now.
    notice.current?.focus()
  }

  return (
    <>
      {moved && (
        <Alert ref={notice} tabIndex={-1} color="yellow" py="xs" radius={0}>
          The order of the rules has changed. Commit or discard that before you add, edit, delete or move rules.
          Comments that were added to the moved rules on the command line get lost.
        </Alert>
      )}
      {lockReason && !moved && (
        <Text size="xs" c="dimmed" px="xs" py={6}>
          {lockReason}
        </Text>
      )}
      {moveError && (
        <Alert color="red" py="xs" radius={0}>
          {moveError}
        </Alert>
      )}
      <DataTable
        embedded
        rows={shown}
        rowKey={(rule) => rule.number}
        columns={[
          { label: '#', render: (rule) => <span className="whitespace-nowrap">{rule.number}</span>, mono: true },
          { label: 'Action', render: (rule) => rule.action || '?' },
          ...(typeof columns === 'function' ? columns(shown) : columns),
          { label: 'Description', render: (rule) => rule.description },
        ]}
        actions={(rule) => {
          const target = `${listTarget} rule ${rule.number}`
          const index = shown.indexOf(rule)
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
                <RowAction kind="edit" target={target} disabled={locked} onClick={() => onEdit(rule)} />
              )}
              <DeleteAction row={rule} path={policyRulePath(node, rule)} target={target} disabled={locked} />
            </>
          )
        }}
        empty="No rules yet."
      />
      {!canMove && !locked && !isFetching && shown.length > 1 && (
        <Text size="xs" c="dimmed" px="xs" py={6}>
          Commit or discard the queued rule changes before you move rules.
        </Text>
      )}
    </>
  )
}

interface EntryFormProps extends Pick<PolicySectionProps<unknown>, 'describeNumber'> {
  node: PolicyNode
  kind: string
  /** undefined = adding a new one. */
  entry?: PolicyEntry
  entries: Queued<PolicyEntry>[]
  checkName: (name: string) => string | undefined
  onClose: () => void
}

/** VyOS only has these numbers for access lists. */
const NUMBER_HINT =
  '1 to 99 and 1300 to 1999 compare only the network, 100 to 199 and 2000 to 2699 also its length.'

function EntryForm({ node, kind, entry, entries, checkName, describeNumber, onClose }: EntryFormProps) {
  const [nameInput, setNameInput] = useState(entry?.name ?? '')
  const [description, setDescription] = useState(entry?.description ?? '')

  const name = nameInput.trim()
  const ops = policyEntryToOps(node, name, entry, description)

  function nameError() {
    if (describeNumber && !name) return 'Enter a number.'
    return newNameError(name, entries) ?? checkName(name)
  }

  return (
    <FormDrawer
      title={entry ? `Edit ${kind} ${name}` : `Add ${kind}`}
      dirty={entry ? ops.length > 0 : !!(name || description)}
      onSubmit={() => queueChanges(ops, { kind: entry ? 'changed' : 'new', text: `${kind} ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label={describeNumber ? 'Number' : 'Name'}
            inputMode={describeNumber ? 'numeric' : undefined}
            placeholder={describeNumber && '10'}
            required={!entry}
            data-autofocus={entry ? undefined : true}
            locked={!!entry}
            value={nameInput}
            onChange={setNameInput}
            error={!entry && (submitted || name) && nameError()}
            hint={describeNumber && NUMBER_HINT}
          />
          {describeNumber && name && !checkName(name) && (
            <Text size="xs" c="dimmed">
              {describeNumber(name)}
            </Text>
          )}
          <TextField
            label="Description"
            data-autofocus={entry ? true : undefined}
            value={description}
            onChange={setDescription}
            error={descriptionError(description)}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

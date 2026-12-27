import { Button, Stack } from '@mantine/core'
import { useState, type ComponentType } from 'react'
import type { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { descriptionError, newNameError } from '../../lib/fieldChecks'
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
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import { AreaAction } from '../AreaLayout'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import EntryCards from '../EntryCards'
import FormDrawer from '../FormDrawer'
import RowAction from '../RowAction'
import Section from '../Section'
import TextField from '../TextField'

export interface PolicyRuleFormProps<R> {
  node: PolicyNode
  /** What the list is, such as "route map". */
  kind: string
  /** The name of the list. */
  list: string
  /** undefined = adding a new rule. */
  rule?: R & PolicyRule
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
  /** From useQueuedConfig('policy'). */
  rows: ReturnType<typeof useQueuedConfig>['rows']
  parseRule: (rule: unknown) => R
  /** The columns between a rule's number and its description. */
  columns: Column<R & PolicyRule>[]
  /** What is wrong with the name of a new list, if anything. */
  checkName: (name: string) => string | undefined
  RuleForm: ComponentType<PolicyRuleFormProps<R>>
}

/** The lists or route maps of one kind, with their rules. */
export default function PolicySection<R extends { action: string; description: string }>({
  node,
  kind,
  title,
  help,
  rows,
  parseRule,
  columns,
  checkName,
  RuleForm,
}: PolicySectionProps<R>) {
  const [entryForm, setEntryForm] = useState<{ entry?: PolicyEntry }>()
  const [ruleForm, setRuleForm] = useState<{ list: string; rule?: R & PolicyRule }>()

  const entries = rows(
    (policy) => parsePolicyEntries(policy, node),
    (entry) => policyPath(node, entry.name),
  )
  const rules = rows(
    (policy) => parsePolicyRules(policy, node, parseRule),
    (rule) => policyRulePath(node, rule),
  )
  const rulesOf = (list: string) => rules.filter((rule) => rule.list === list)

  const addButton = <Button onClick={() => setEntryForm({})}>Add {kind}</Button>
  const cards = (
    <EntryCards
      entries={entries}
      name={(entry) => entry.name}
      kind={kind}
      details={(entry) => entry.description}
      rowName="rule"
      rowCount={(entry) => rulesOf(entry.name).length}
      onAddRow={(entry) => setRuleForm({ list: entry.name })}
      actions={(entry) => {
        const target = `${kind} ${entry.name}`
        return (
          <>
            {entry.queued !== 'deleted' && (
              <RowAction kind="edit" target={target} onClick={() => setEntryForm({ entry })} />
            )}
            <DeleteAction row={entry} path={policyPath(node, entry.name)} target={target} />
          </>
        )
      }}
      table={(entry) => (
        <DataTable
          embedded
          rows={rulesOf(entry.name)}
          rowKey={(rule) => rule.number}
          columns={[
            { label: '#', render: (rule) => <span className="whitespace-nowrap">{rule.number}</span>, mono: true },
            { label: 'Action', render: (rule) => rule.action || '?' },
            ...columns,
            { label: 'Description', render: (rule) => rule.description },
          ]}
          actions={(rule) => {
            const target = `${kind} ${entry.name} rule ${rule.number}`
            return (
              <>
                {rule.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setRuleForm({ list: entry.name, rule })} />
                )}
                <DeleteAction row={rule} path={policyRulePath(node, rule)} target={target} />
              </>
            )
          }}
          empty="No rules yet."
        />
      )}
      empty={`No ${kind}s yet.`}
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

interface EntryFormProps {
  node: PolicyNode
  kind: string
  /** undefined = adding a new one. */
  entry?: PolicyEntry
  entries: Queued<PolicyEntry>[]
  checkName: (name: string) => string | undefined
  onClose: () => void
}

function EntryForm({ node, kind, entry, entries, checkName, onClose }: EntryFormProps) {
  const [nameInput, setNameInput] = useState(entry?.name ?? '')
  const [description, setDescription] = useState(entry?.description ?? '')

  const name = nameInput.trim()
  const ops = policyEntryToOps(node, name, entry, description)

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
            label="Name"
            required={!entry}
            data-autofocus={entry ? undefined : true}
            disabled={!!entry}
            value={nameInput}
            onChange={setNameInput}
            error={!entry && (submitted || name) && (newNameError(name, entries) ?? checkName(name))}
          />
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

import { Button } from '@mantine/core'
import { useState, type ComponentType } from 'react'
import { UNKNOWN_CONNECTION, useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useVpp } from '../../hooks/useVpp'
import { descriptionError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { aclPath, aclRulePath, aclToOps, parseAcls, type Acl, type AclRuleFormat, type AclType, type RuleId } from '../../lib/vppAclForm'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import EntryCards from '../EntryCards'
import EntryDrawer from '../EntryDrawer'
import RowAction from '../RowAction'
import Section from '../Section'
import TextField from '../TextField'
import type { AclRuleFormProps } from './AclRuleForms'

interface AclSectionProps<R extends { action: string; description: string }> {
  type: AclType
  title: string
  help: string
  format: AclRuleFormat<R>
  /** Between the action and the description. */
  columns: Column<R & RuleId>[]
  RuleForm: ComponentType<AclRuleFormProps<R>>
  /** The interfaces that check an ACL. */
  usersOf: (acl: string) => string[]
}

/** The ACLs of one type, with their rules. */
export default function AclSection<R extends { action: string; description: string }>({
  type,
  title,
  help,
  format,
  columns,
  RuleForm,
  usersOf,
}: AclSectionProps<R>) {
  const { rows } = useVpp()
  const { connection, unknown, loading } = useConnectionWarnings(useQueuedConfig('interfaces').data?.data)
  const [aclForm, setAclForm] = useState<{ acl?: Acl }>()
  const [ruleForm, setRuleForm] = useState<{ acl: string; rule?: R & RuleId }>()

  const acls = rows(
    (vpp) => parseAcls(vpp, type),
    ({ name }) => aclPath(type, 'tag-name', name),
  )
  const rules = rows(format.parse, (rule) => aclRulePath(type, rule))
  const rulesOf = (acl: string) => rules.filter((rule) => rule.acl === acl)
  const noun = `${type === 'ip' ? 'IP' : 'MAC'} ACL`

  /** VyOS rejects the type without any ACL, so it goes with the last. */
  const isLast = ({ name, queued }: Queued<Acl>) =>
    queued !== 'new' && acls.every((other) => other.name === name || other.queued === 'deleted')

  const users = (acl: string) => new Intl.ListFormat('en').format(usersOf(acl))

  /** What a rule of the ACL can cut off. */
  function lockout(acl: string) {
    const own = usersOf(acl).map(connection).find(Boolean)
    if (own) return `${own} If no other rule permits your connection, you lose access. Use Safe apply.`
    const possible = usersOf(acl).filter(unknown)
    if (possible.length === 0) return
    const names = new Intl.ListFormat('en', { type: 'disjunction' }).format(possible)
    return `${UNKNOWN_CONNECTION} If it is ${names}, and no other rule permits your connection, you lose access. Use Safe apply.`
  }

  const addButton = <Button onClick={() => setAclForm({})}>Add {noun}</Button>

  return (
    <Section title={title} help={help} action={addButton}>
      <EntryCards
        entries={acls}
        name={({ name }) => name}
        kind={noun}
        details={({ name, description }) =>
          [description, usersOf(name).length > 0 ? `used by ${users(name)}` : 'not used yet'].filter(Boolean).join(' · ')
        }
        rowName="rule"
        rowCount={({ name }) => rulesOf(name).length}
        onAddRow={({ name }) => setRuleForm({ acl: name })}
        actions={(acl) => {
          const target = `${noun} ${acl.name}`
          return (
            <>
              {acl.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setAclForm({ acl })} />}
              <DeleteAction
                row={acl}
                path={isLast(acl) ? aclPath(type) : aclPath(type, 'tag-name', acl.name)}
                target={target}
                warning={
                  usersOf(acl.name).length > 0
                    ? `Used by ${users(acl.name)}. Without it, everything passes there, unless another ACL is left.${
                        isLast(acl) ? '' : ' Take it off there too, or VyOS rejects the commit.'
                      }`
                    : undefined
                }
              />
            </>
          )
        }}
        table={(acl) => (
          <DataTable
            embedded
            rows={rulesOf(acl.name)}
            rowKey={({ number }) => number}
            columns={[
              { label: '#', render: ({ number }) => number, mono: true },
              { label: 'Action', render: ({ action }) => action || '?' },
              ...columns,
              { label: 'Description', render: ({ description }) => description },
            ]}
            actions={(rule) => {
              const target = `${noun} ${acl.name} rule ${rule.number}`
              return (
                <>
                  {rule.queued !== 'deleted' && (
                    <RowAction kind="edit" target={target} onClick={() => setRuleForm({ acl: acl.name, rule })} />
                  )}
                  <DeleteAction
                    row={rule}
                    path={aclRulePath(type, rule)}
                    target={target}
                    warning={rule.action === 'deny' ? undefined : lockout(acl.name)}
                    disabled={loading}
                  />
                </>
              )
            }}
            empty="No rules yet. VyOS needs at least one."
            emptyAction={
              <Button variant="default" onClick={() => setRuleForm({ acl: acl.name })}>
                Add rule
              </Button>
            }
          />
        )}
        empty={`No ${noun}s yet.`}
        emptyAction={addButton}
      />

      {aclForm && (
        <EntryDrawer
          noun={noun}
          entry={aclForm.acl}
          blank={{ name: '', description: '' }}
          rows={acls}
          toOps={(before, after) => aclToOps(type, before, after)}
          namePlaceholder="lan-in"
          onClose={() => setAclForm(undefined)}
        >
          {(form) => (
            <TextField
              label="Description"
              {...fieldOf(form)('description')}
              error={descriptionError(form.values.description)}
            />
          )}
        </EntryDrawer>
      )}
      {ruleForm && (
        <RuleForm {...ruleForm} rules={rulesOf(ruleForm.acl)} lockout={lockout(ruleForm.acl)} onClose={() => setRuleForm(undefined)} />
      )}
    </Section>
  )
}

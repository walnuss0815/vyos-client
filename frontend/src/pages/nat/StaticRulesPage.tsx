import { Button, Group } from '@mantine/core'
import { useState } from 'react'
import { AreaAction, AreaHelp } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadState from '../../components/LoadState'
import NATStaticRuleForm from '../../components/nat/NATStaticRuleForm'
import { RenumberButton, RuleLockNotice } from '../../components/RenumberRules'
import RowAction from '../../components/RowAction'
import { useStaticNATRules } from '../../hooks/useNATConfig'
import { useRuleLock } from '../../hooks/useRuleLock'
import { useAppConnection } from '../../hooks/useAppConnection'
import { natStaticRulePath } from '../../lib/natParse'
import { cutsWarning, staticCarriesApp, staticRenumberWarning } from '../../lib/natWarnings'
import type { NATStaticRule } from '../../lib/natTypes'
import { renumberedRows } from '../../lib/ruleOrder'

const columns: Column<NATStaticRule>[] = [
  { label: '#', render: (rule) => rule.number, mono: true, fixed: true },
  { label: 'Description', render: (rule) => rule.description },
  { label: 'Interface', render: (rule) => rule.interfaceName, mono: true },
  { label: 'Destination', render: (rule) => rule.destinationAddress, mono: true },
  { label: 'Translation', render: (rule) => rule.translationAddress, mono: true },
]

export default function StaticRulesPage() {
  const { rules: queuedRules, loaded, isError } = useStaticNATRules()
  const lock = useRuleLock(['nat', 'static', 'rule'])
  const { moved, locked } = lock
  const rules = moved ? renumberedRows(queuedRules) : queuedRules
  const { app, loading } = useAppConnection()
  // See NATRuleList.
  const [form, setForm] = useState<{ rule?: NATStaticRule }>()

  const addButton = (
    <Button disabled={locked} onClick={() => setForm({})}>
      Add rule
    </Button>
  )

  return (
    <>
      <AreaHelp text="Ties an external IPv4 address to an internal one, in both directions and for all protocols." />
      <AreaAction>
        <Group gap="xs">
          <RenumberButton
            lock={lock}
            rules="static NAT rules"
            warning={staticRenumberWarning(rules, window.location)}
            danger
          />
          {addButton}
        </Group>
      </AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load NAT configuration.">
        <RuleLockNotice lock={lock} />
        <DataTable
          rows={rules}
          rowKey={(rule) => rule.number}
          columns={columns}
          actions={(rule) => {
            const target = `static NAT rule ${rule.number}`
            return (
              <>
                {rule.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} disabled={locked} onClick={() => setForm({ rule })} />
                )}
                <DeleteAction
                  row={rule}
                  path={natStaticRulePath(rule.number)}
                  target={target}
                  warning={staticCarriesApp(rule.destinationAddress, app, rule.interfaceName) ? cutsWarning('delete', false) : undefined}
                  disabled={locked || loading}
                />
              </>
            )
          }}
          empty="No static NAT rules yet."
          emptyAction={addButton}
        />
      </LoadState>

      {form && <NATStaticRuleForm rule={form.rule} rules={rules} onClose={() => setForm(undefined)} />}
    </>
  )
}

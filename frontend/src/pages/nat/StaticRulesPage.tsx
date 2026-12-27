import { Button } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadState from '../../components/LoadState'
import NATStaticRuleForm from '../../components/nat/NATStaticRuleForm'
import RowAction from '../../components/RowAction'
import { useNATConfig } from '../../hooks/useNATConfig'
import { natStaticRulePath } from '../../lib/natParse'
import type { NATStaticRule } from '../../lib/natTypes'

const columns: Column<NATStaticRule>[] = [
  { label: '#', render: (rule) => rule.number, mono: true, fixed: true },
  { label: 'Description', render: (rule) => rule.description },
  { label: 'Interface', render: (rule) => rule.interfaceName, mono: true },
  { label: 'Destination', render: (rule) => rule.destinationAddress, mono: true },
  { label: 'Translation', render: (rule) => rule.translationAddress, mono: true },
]

export default function StaticRulesPage() {
  const { staticRules, loaded, isError } = useNATConfig()
  // See NATRuleList.
  const [form, setForm] = useState<{ rule?: NATStaticRule }>()

  const addButton = <Button onClick={() => setForm({})}>Add rule</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load NAT configuration.">
        <DataTable
          rows={staticRules}
          rowKey={(rule) => rule.number}
          columns={columns}
          actions={(rule) => {
            const target = `static NAT rule ${rule.number}`
            return (
              <>
                {rule.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ rule })} />}
                <DeleteAction row={rule} path={natStaticRulePath(rule.number)} target={target} />
              </>
            )
          }}
          empty="No static NAT rules yet."
          emptyAction={addButton}
        />
      </LoadState>

      {form && <NATStaticRuleForm rule={form.rule} rules={staticRules} onClose={() => setForm(undefined)} />}
    </>
  )
}

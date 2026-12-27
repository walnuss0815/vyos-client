import { Badge, Button } from '@mantine/core'
import { useState } from 'react'
import { useNATConfig } from '../../hooks/useNATConfig'
import { natRulePath } from '../../lib/natParse'
import type { NATMatch, NATRule, NATRuleKind } from '../../lib/natTypes'
import { AreaAction } from '../AreaLayout'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import LoadState from '../LoadState'
import RowAction from '../RowAction'
import NATRuleForm from './NATRuleForm'

const columns: Column<NATRule>[] = [
  { label: '#', render: (rule) => rule.number, mono: true, fixed: true },
  { label: 'Description', render: (rule) => rule.description },
  { label: 'Interface', render: (rule) => rule.interfaceName ?? 'any', mono: true },
  { label: 'Source', render: (rule) => summarizeMatch(rule.source), mono: true },
  { label: 'Destination', render: (rule) => summarizeMatch(rule.destination), mono: true },
  { label: 'Translation', render: summarizeTranslation, mono: true },
]

/** The source or destination NAT rules, in the order VyOS checks them. */
export default function NATRuleList({ kind }: { kind: NATRuleKind }) {
  const { sourceRules, destinationRules, loaded, isError } = useNATConfig()
  const rules = kind === 'source' ? sourceRules : destinationRules
  // The rule as it was when the form opened: a refresh in between must not
  // change what the input is compared with.
  const [form, setForm] = useState<{ rule?: NATRule }>()

  const addButton = <Button onClick={() => setForm({})}>Add rule</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load NAT configuration.">
        <DataTable
          rows={rules}
          rowKey={(rule) => rule.number}
          columns={columns}
          badges={(rule) => rule.disabled && <Badge color="gray">Disabled</Badge>}
          actions={(rule) => {
            const target = `${kind} NAT rule ${rule.number}`
            return (
              <>
                {rule.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ rule })} />}
                <DeleteAction row={rule} path={natRulePath(kind, rule.number)} target={target} />
              </>
            )
          }}
          empty={`No ${kind} NAT rules yet.`}
          emptyAction={addButton}
        />
      </LoadState>

      {form && <NATRuleForm kind={kind} rule={form.rule} rules={rules} onClose={() => setForm(undefined)} />}
    </>
  )
}

function summarizeMatch(match: NATMatch): string {
  const parts: string[] = []
  if (match.address) parts.push(match.address)
  if (match.port) parts.push(`:${match.port}`)
  if (match.addressGroup) parts.push(`grp:${match.addressGroup}`)
  if (match.networkGroup) parts.push(`grp:${match.networkGroup}`)
  if (match.portGroup) parts.push(`grp:${match.portGroup}`)
  return parts.length > 0 ? parts.join(' ') : 'any'
}

function summarizeTranslation(rule: NATRule): string {
  if (rule.exclude) return 'not translated'
  if (rule.otherTranslation) return rule.otherTranslation
  if (rule.redirectPort) return `redirect :${rule.redirectPort}`
  const parts: string[] = []
  if (rule.translationAddress) parts.push(rule.translationAddress)
  if (rule.translationPort) parts.push(`:${rule.translationPort}`)
  return parts.length > 0 ? parts.join(' ') : '—'
}

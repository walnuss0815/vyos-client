import { Badge, Button, Group } from '@mantine/core'
import { useState } from 'react'
import { useNATConfig } from '../../hooks/useNATConfig'
import { hitsColumn, useRuleHits } from '../../hooks/useRuleHits'
import { natRulePath } from '../../lib/natParse'
import type { NATRule, NATRuleKind } from '../../lib/natTypes'
import { OTHER_CONDITIONS, summarizeMatch } from '../../lib/ruleSummary'
import { getNATHits } from '../../lib/vyosApi'
import { AreaAction } from '../AreaLayout'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import LoadState from '../LoadState'
import RowAction from '../RowAction'
import { HitsButton, HitsNote } from '../RuleHits'
import NATRuleForm from './NATRuleForm'

const columns: Column<NATRule>[] = [
  { label: '#', render: (rule) => rule.number, mono: true, fixed: true },
  { label: 'Description', render: (rule) => rule.description },
  { label: 'Interface', render: summarizeConditions, mono: true },
  { label: 'Source', render: (rule) => summarizeMatch(rule.source), mono: true },
  { label: 'Destination', render: (rule) => summarizeMatch(rule.destination), mono: true },
  { label: 'Translation', render: summarizeTranslation, mono: true },
]

/** The source or destination NAT rules, in the order VyOS checks them. */
export default function NATRuleList({ kind }: { kind: NATRuleKind }) {
  const { sourceRules, destinationRules, loaded, isError } = useNATConfig()
  const rules = kind === 'source' ? sourceRules : destinationRules
  const hits = useRuleHits(['nat-hits', kind], () => getNATHits(kind))
  // VyOS only counts for what is committed.
  const canCount = rules.some((rule) => rule.queued !== 'new')
  const ruleHits = canCount ? hits.data?.rules : undefined
  // The rule as it was when the form opened: a refresh in between must not
  // change what the input is compared with.
  const [form, setForm] = useState<{ rule?: NATRule }>()

  const addButton = <Button onClick={() => setForm({})}>Add rule</Button>

  return (
    <>
      <AreaAction>
        <Group gap="xs">
          {canCount && <HitsButton query={hits} />}
          {addButton}
        </Group>
      </AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load NAT configuration.">
        <DataTable
          rows={rules}
          rowKey={(rule) => rule.number}
          columns={ruleHits ? [...columns, hitsColumn(ruleHits)] : columns}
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
        {ruleHits && (
          <HitsNote hits={ruleHits}>
            Counted since the last firewall or NAT change, only the first packet of each connection.
          </HitsNote>
        )}
      </LoadState>

      {form && <NATRuleForm kind={kind} rule={form.rule} rules={rules} onClose={() => setForm(undefined)} />}
    </>
  )
}

function summarizeConditions({ interfaceName, interfaceGroup, otherConditions }: NATRule): string {
  const interfaces = interfaceName ?? (interfaceGroup ? `grp:${interfaceGroup}` : 'any')
  return otherConditions ? `${interfaces}, ${OTHER_CONDITIONS}` : interfaces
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

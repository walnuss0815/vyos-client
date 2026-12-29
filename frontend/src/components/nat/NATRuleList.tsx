import { Badge, Button, Group } from '@mantine/core'
import { useState } from 'react'
import { useNATRules } from '../../hooks/useNATConfig'
import { hitsColumn, useRuleHits } from '../../hooks/useRuleHits'
import { natKind, natRulePath } from '../../lib/natParse'
import type { NATRule, NATRuleKind } from '../../lib/natTypes'
import { OTHER_CONDITIONS, summarizeMatch } from '../../lib/ruleSummary'
import { getNATHits } from '../../lib/vyosApi'
import { AreaAction } from '../AreaLayout'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import LoadState from '../LoadState'
import RowAction from '../RowAction'
import { HitsButton, HitsNote } from '../RuleHits'
import Section from '../Section'
import NATRuleForm from './NATRuleForm'

const columns: Column<NATRule>[] = [
  { label: '#', render: (rule) => rule.number, mono: true, fixed: true },
  { label: 'Description', render: (rule) => rule.description },
  { label: 'Interface', render: summarizeConditions, mono: true },
  { label: 'Source', render: (rule) => summarizeMatch(rule.source), mono: true },
  { label: 'Destination', render: (rule) => summarizeMatch(rule.destination), mono: true },
  { label: 'Translation', render: summarizeTranslation, mono: true },
]

const NAT66_TEXTS = {
  source: {
    help: 'They change the sender of outgoing traffic, for example if the provider gives you a single prefix for several networks, or a new one all the time.',
    empty: 'No source NAT66 rules yet. Normally IPv6 needs none, because every device has a public address.',
  },
  destination: {
    help: 'They forward incoming traffic, for example to a server that has an address from another prefix.',
    empty: 'No destination NAT66 rules yet. To open a port of a device with a public IPv6 address, a firewall rule is enough.',
  },
}

/** The source or destination rules of NAT or NAT66, in the order VyOS checks
 * them. Those of NAT66 share a page, so they are a section of it. */
export default function NATRuleList({ kind }: { kind: NATRuleKind }) {
  const { isIpv6, root, side, name } = natKind(kind)
  const { rules, loaded, isError } = useNATRules(kind)
  const hits = useRuleHits(['nat-hits', kind], () => getNATHits(root, side))
  // VyOS only counts for what is committed.
  const canCount = rules.some((rule) => rule.queued !== 'new')
  const ruleHits = canCount ? hits.data?.rules : undefined
  // The rule as it was when the form opened: a refresh in between must not
  // change what the input is compared with.
  const [form, setForm] = useState<{ rule?: NATRule }>()

  const addButton = <Button onClick={() => setForm({})}>{isIpv6 ? `Add ${side} rule` : 'Add rule'}</Button>
  const buttons = (
    <Group gap="xs">
      {canCount && <HitsButton query={hits} />}
      {addButton}
    </Group>
  )

  const list = (
    <>
      <LoadState loaded={loaded} isError={isError} error="Failed to load NAT configuration.">
        <DataTable
          rows={rules}
          rowKey={(rule) => rule.number}
          columns={ruleHits ? [...columns, hitsColumn(ruleHits)] : columns}
          badges={(rule) => rule.disabled && <Badge color="gray">Disabled</Badge>}
          actions={(rule) => {
            const target = `${name} ${rule.number}`
            return (
              <>
                {rule.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ rule })} />}
                <DeleteAction row={rule} path={natRulePath(kind, rule.number)} target={target} />
              </>
            )
          }}
          empty={isIpv6 ? NAT66_TEXTS[side].empty : `No ${name}s yet.`}
          emptyAction={isIpv6 ? undefined : addButton}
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

  if (isIpv6) {
    return (
      <Section title={side === 'source' ? 'Source rules' : 'Destination rules'} help={NAT66_TEXTS[side].help} action={buttons}>
        {list}
      </Section>
    )
  }
  return (
    <>
      <AreaAction>{buttons}</AreaAction>
      {list}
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

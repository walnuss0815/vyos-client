import { Badge, Button, Group } from '@mantine/core'
import { useState } from 'react'
import { useAppConnection } from '../../hooks/useAppConnection'
import { useNATRules } from '../../hooks/useNATConfig'
import { hitsColumn, useRuleHits } from '../../hooks/useRuleHits'
import { useRuleLock } from '../../hooks/useRuleLock'
import { natKind, natRulePath } from '../../lib/natParse'
import { natQuestions, renumberWarning } from '../../lib/natWarnings'
import type { NATRule, NATRuleKind } from '../../lib/natTypes'
import { renumberedRows } from '../../lib/ruleOrder'
import { OTHER_CONDITIONS, summarizeMatch } from '../../lib/ruleSummary'
import { getNATHits } from '../../lib/vyosApi'
import { AreaAction } from '../AreaLayout'
import type { Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import DisableAction from '../DisableAction'
import FilteredTable from '../FilteredTable'
import LoadState from '../LoadState'
import { RenumberButton, RuleLockNotice } from '../RenumberRules'
import RowAction from '../RowAction'
import { HitsButton, NoHitsNote } from '../RuleHits'
import Section from '../Section'
import NATRuleForm from './NATRuleForm'

const columns: Column<NATRule>[] = [
  { label: '#', render: (rule) => rule.number, mono: true, fixed: true },
  { label: 'Description', render: (rule) => rule.description },
  { label: 'Interface', render: summarizeConditions, mono: true },
  { label: 'Protocol', render: (rule) => rule.protocol ?? 'all', mono: true },
  { label: 'Source', render: (rule) => summarizeMatch(rule.source), mono: true },
  { label: 'Destination', render: (rule) => summarizeMatch(rule.destination), mono: true },
  { label: 'Translation', render: summarizeTranslation, mono: true },
]

/** What the filter looks at: everything that the list shows. */
const filterValues = (rule: NATRule) => [
  rule.number,
  rule.description ?? '',
  rule.protocol ?? '',
  summarizeConditions(rule),
  summarizeMatch(rule.source),
  summarizeMatch(rule.destination),
  summarizeTranslation(rule),
]

const NAT66_TEXTS = {
  source: {
    help: 'They change the sender of outgoing traffic, for example if the provider gives you a single prefix for several networks, or a new one all the time.',
    empty: 'No source NAT66 rules yet. Normally, IPv6 needs none.',
  },
  destination: {
    help: 'They forward incoming traffic, for example to a server that has an address from another prefix.',
    empty: 'No destination NAT66 rules yet. To open a port, a firewall rule is usually enough.',
  },
}

/** The source or destination rules of NAT or NAT66, in the order VyOS checks
 * them. Those of NAT66 share a page, so they are a section of it. */
export default function NATRuleList({ kind }: { kind: NATRuleKind }) {
  const { isIpv6, root, side, name } = natKind(kind)
  const { rules: queuedRules, loaded, isError } = useNATRules(kind)
  const lock = useRuleLock([root, side, 'rule'])
  const { moved, locked } = lock
  const rules = moved ? renumberedRows(queuedRules) : queuedRules
  const hits = useRuleHits(['nat-hits', kind], () => getNATHits(root, side))
  // VyOS only counts for what is committed.
  const canCount = rules.some((rule) => rule.queued !== 'new')
  const ruleHits = canCount && !locked ? hits.data?.rules : undefined
  const { app, loading } = useAppConnection()
  // The rule as it was when the form opened: a refresh in between must not
  // change what the input is compared with.
  const [form, setForm] = useState<{ rule?: NATRule }>()

  const addButton = (
    <Button disabled={locked} onClick={() => setForm({})}>
      {isIpv6 ? `Add ${side} rule` : 'Add rule'}
    </Button>
  )
  const asks = (rule: NATRule) => natQuestions(kind, rule, app)
  const buttons = (
    <Group gap="xs">
      {canCount && <HitsButton query={hits} help="Counted since the last firewall or NAT change, only the first packet of each connection." disabled={locked} />}
      <RenumberButton
        lock={lock}
        rules={`${name}s`}
        label={isIpv6 ? `Renumber ${side} rules` : undefined}
        warning={renumberWarning(kind, rules, window.location)}
        danger
      />
      {addButton}
    </Group>
  )

  const list = (
    <>
      <LoadState loaded={loaded} isError={isError} error="Failed to load NAT configuration.">
        <RuleLockNotice lock={lock} />
        <FilteredTable
          rows={rules}
          rowKey={(rule) => rule.number}
          columns={ruleHits ? [...columns, hitsColumn(ruleHits)] : columns}
          filterBy={filterValues}
          filterPlaceholder="Part of a number, description, address or port"
          badges={(rule) => rule.disabled && <Badge color="gray">Disabled</Badge>}
          actions={(rule) => {
            const target = `${name} ${rule.number}`
            return (
              <>
                {rule.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} disabled={locked} onClick={() => setForm({ rule })} />
                )}
                <DisableAction
                  row={rule}
                  path={natRulePath(kind, rule.number)}
                  target={target}
                  warning={asks(rule).disable}
                  enableWarning={asks(rule).enable}
                  locked={locked || loading}
                />
                <DeleteAction
                  row={rule}
                  path={natRulePath(kind, rule.number)}
                  target={target}
                  warning={asks(rule).delete}
                  disabled={locked || loading}
                />
              </>
            )
          }}
          empty={isIpv6 ? NAT66_TEXTS[side].empty : `No ${name}s yet.`}
          emptyAction={addButton}
        />
        {ruleHits && <NoHitsNote hits={ruleHits} />}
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

const list = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(', ')

function summarizeConditions({ interfaceName, interfaceGroup, packetType, otherConditions }: NATRule): string {
  return list(
    interfaceName ?? (interfaceGroup ? `grp:${interfaceGroup}` : 'any'),
    packetType && `packet type ${packetType}`,
    otherConditions && OTHER_CONDITIONS,
  )
}

function summarizeTranslation(rule: NATRule): string {
  if (rule.exclude) return list('not translated', rule.log && 'logged')
  return list(
    summarizeTarget(rule),
    rule.portMapping === 'random' && 'random port',
    rule.addressMapping === 'persistent' && 'same address for each client',
    rule.log && 'logged',
  )
}

function summarizeTarget(rule: NATRule): string {
  // VyOS ignores the other translations then.
  if (rule.backends.length > 0) {
    const backends = rule.backends.map(({ address, weight }) => `${address} (${weight || 'no weight'})`)
    // Next to random, VyOS ignores the others.
    const hash = rule.hash.length > 0 && !rule.hash.includes('random') && `by ${rule.hash.join(' and ')}`
    return [`one of ${backends.join(', ')}`, rule.translationPort && `:${rule.translationPort}`, hash].filter(Boolean).join(' ')
  }
  if (rule.otherTranslation) return rule.otherTranslation
  if (rule.redirectPort) return `redirect :${rule.redirectPort}`
  const parts: string[] = []
  if (rule.translationAddress) parts.push(rule.translationAddress)
  if (rule.translationPort) parts.push(`:${rule.translationPort}`)
  return parts.length > 0 ? parts.join(' ') : '—'
}

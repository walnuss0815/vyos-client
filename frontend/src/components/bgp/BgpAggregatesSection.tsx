import { useState } from 'react'
import { inVrf } from '../../lib/bgpForm'
import {
  aggregateKindError,
  bgpAggregatePath,
  bgpAggregateToOps,
  blankBgpAggregate,
  describePrefix,
  KIND_LABELS,
  kindsIn,
  type BgpAggregate,
  type BgpNetworkKind,
} from '../../lib/bgpNetworkForm'
import { prefixError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'
import PolicyNameField from '../PolicyNameField'
import NetworkKindField from './NetworkKindField'

type Row = BgpAggregate & { name: string }

interface BgpAggregatesSectionProps {
  root: string[]
  aggregates: Queued<BgpAggregate>[]
}

/** The summaries of networks that BGP announces. */
export default function BgpAggregatesSection({ root, aggregates }: BgpAggregatesSectionProps) {
  const rows = aggregates.map((aggregate) => ({ ...aggregate, name: describePrefix(aggregate) }))

  return (
    <EntryList
      title="Summaries"
      help="Announces one large network for several small ones, as long as at least one of them is in BGP."
      noun="summary"
      plural="summaries"
      area={`BGP${inVrf(root)}`}
      rows={rows}
      path={(name) => bgpAggregatePath(root, aggregates[rows.findIndex((row) => row.name === name)])}
      columns={[
        { label: 'Prefix', render: (row) => row.prefix, mono: true },
        ...(rows.some(({ kind }) => kind !== 'unicast')
          ? [{ label: 'Kind', render: ({ kind }: Row) => KIND_LABELS[kind] }]
          : []),
        { label: 'Networks in it', render: (row) => (row.summaryOnly ? 'hidden' : 'also announced') },
        { label: 'Route map', render: (row) => row.routeMap, mono: true },
      ]}
      form={(entry, onClose) => (
        <SummaryDrawer root={root} entry={entry} aggregates={aggregates} onClose={onClose} />
      )}
    />
  )
}

interface SummaryDrawerProps extends BgpAggregatesSectionProps {
  entry?: Row
  onClose: () => void
}

function SummaryDrawer({ root, entry, aggregates, onClose }: SummaryDrawerProps) {
  const [kind, setKind] = useState<BgpNetworkKind>(entry?.kind ?? 'unicast')
  const [initial] = useState<Row>(() => entry ?? { ...blankBgpAggregate(), kind: 'unicast', prefix: '', name: '' })

  return (
    <EntryDrawer
      noun={kind === 'unicast' ? 'summary' : `${KIND_LABELS[kind]} summary`}
      area={`BGP${inVrf(root)}`}
      entry={entry && { ...entry, name: entry.prefix }}
      blank={initial}
      rows={aggregates.filter((other) => other.kind === kind).map((other) => ({ ...other, name: other.prefix }))}
      toOps={(before, after) => bgpAggregateToOps(root, before, { ...after, kind, prefix: after.name })}
      nameLabel="Prefix"
      namePlaceholder="198.51.0.0/16"
      checkName={(prefix) => prefixError(prefix, prefix.includes(':'))}
      onClose={onClose}
    >
      {(form) => {
        const field = fieldOf(form)
        return (
          <>
            <CheckField
              label="Only announce the summary"
              {...field('summaryOnly')}
              hint="Hides the networks in it from all neighbors."
            />
            <CheckField
              label="List the AS numbers of the networks in it"
              {...field('asSet')}
              hint="Prevents loops if the networks come from other ASes. Many routers drop such routes today."
            />
            <PolicyNameField
              label="Route map"
              node="route-map"
              ifMissing="Create it before you commit."
              {...field('routeMap')}
              hint="Changes what is announced with the summary, such as communities."
            />
            <NetworkKindField
              value={kind}
              onChange={entry ? undefined : setKind}
              kinds={kindsIn(root).filter((other) => other !== 'vpn')}
              error={aggregateKindError(kind, form.values.name)}
            />
          </>
        )
      }}
    </EntryDrawer>
  )
}

import { useState } from 'react'
import {
  bgpAggregatePath,
  bgpAggregateToOps,
  blankBgpAggregate,
  type BgpAggregate,
} from '../../lib/bgpNetworkForm'
import { prefixError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'
import PolicyNameField from '../PolicyNameField'

type Row = BgpAggregate & { name: string }

interface BgpAggregatesSectionProps {
  root: string[]
  aggregates: Queued<BgpAggregate>[]
}

/** The summaries of networks that BGP announces. */
export default function BgpAggregatesSection({ root, aggregates }: BgpAggregatesSectionProps) {
  const [blank] = useState<Row>(() => ({ ...blankBgpAggregate(), prefix: '', name: '' }))
  const rows = aggregates.map((aggregate) => ({ ...aggregate, name: aggregate.prefix }))
  const toOps = (before: Row | undefined, after: Row) =>
    bgpAggregateToOps(root, before, { ...after, prefix: after.name })

  return (
    <EntryList
      title="Summaries"
      help="Announces one large network for several small ones, as long as at least one of them is in BGP."
      noun="summary"
      plural="summaries"
      area="BGP"
      rows={rows}
      path={(name) => bgpAggregatePath(root, name)}
      columns={[
        { label: 'Prefix', render: (row) => row.name, mono: true },
        { label: 'Networks in it', render: (row) => (row.summaryOnly ? 'hidden' : 'also announced') },
        { label: 'Route map', render: (row) => row.routeMap, mono: true },
      ]}
      form={(entry, onClose) => (
        <EntryDrawer
          noun="summary"
          area="BGP"
          entry={entry}
          blank={blank}
          rows={rows}
          toOps={toOps}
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
              </>
            )
          }}
        </EntryDrawer>
      )}
    />
  )
}

import { useQuery, type QueryKey } from '@tanstack/react-query'
import type { Column } from '../components/DataTable'
import { formatBytes } from '../lib/formatBytes'
import type { Queued } from '../lib/queuedRows'
import type { RuleHits } from '../lib/vyosApi'

/**
 * The hits of rules, for a HitsButton. They are only loaded with `refetch`:
 * with many rules, that takes VyOS seconds. Every commit drops them, see
 * forgetRuleHits.
 */
export function useRuleHits<T>(queryKey: QueryKey, queryFn: () => Promise<T>) {
  return useQuery({ queryKey, queryFn, enabled: false, meta: { ruleHits: true } })
}

/** Stays empty for a rule without a counter that belongs to what is shown:
 * 0 would look like an unused rule. */
export function hitsColumn(hits: RuleHits): Column<Queued<{ number: string; disabled: boolean }>> {
  return {
    label: 'Hits',
    render: ({ number, disabled, queued }) => {
      const counted = queued || disabled ? undefined : hits[number]
      // Breaks only before the bracket.
      return counted && `${counted.packets.toLocaleString('en')} (${formatBytes(counted.bytes).replace(' ', '\u00a0')})`
    },
  }
}

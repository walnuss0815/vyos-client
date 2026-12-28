import { Text } from '@mantine/core'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { RuleHits } from '../lib/vyosApi'
import LoadButton from './LoadButton'

/** Loads the hits from useRuleHits, and again after that. */
export function HitsButton({ query, disabled }: { query: UseQueryResult<unknown>; disabled?: boolean }) {
  return <LoadButton query={query} label="Show hits" error="Failed to load the hits." disabled={disabled} />
}

/** Says below the table what the hits mean, or that there are none. */
export function HitsNote({ hits, children }: { hits: RuleHits | undefined; children: ReactNode }) {
  return (
    <Text size="xs" c="dimmed" mt="xs">
      {hits && Object.keys(hits).length > 0 ? children : 'VyOS returned no hits for these rules.'}
    </Text>
  )
}

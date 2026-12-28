import { Button, Text } from '@mantine/core'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { RuleHits } from '../lib/vyosApi'

/** Loads the hits from useRuleHits, and again after that. */
export function HitsButton({ query, disabled }: { query: UseQueryResult<unknown>; disabled?: boolean }) {
  const { data, isError, isFetching, refetch } = query
  return (
    <>
      {isError && !isFetching && (
        <Text size="sm" c="red" role="alert">
          Failed to load the hits.
        </Text>
      )}
      <Button variant="default" loading={isFetching} disabled={disabled} onClick={() => void refetch()}>
        {data === undefined ? 'Show hits' : 'Refresh'}
      </Button>
    </>
  )
}

/** Says below the table what the hits mean, or that there are none. */
export function HitsNote({ hits, children }: { hits: RuleHits | undefined; children: ReactNode }) {
  return (
    <Text size="xs" c="dimmed" mt="xs">
      {hits && Object.keys(hits).length > 0 ? children : 'VyOS returned no hits for these rules.'}
    </Text>
  )
}

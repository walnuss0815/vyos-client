import { Alert, Group } from '@mantine/core'
import { type Query, useIsFetching, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import BusyButton from './BusyButton'

const failedQueries = {
  type: 'active' as const,
  predicate: (query: Query) => query.state.status === 'error',
}

/** Error message for a failed data load, with a button that refetches
 * every failed query currently in use on the page. */
export default function LoadError({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const refetching = useIsFetching(failedQueries) > 0

  return (
    <Alert color="red" mb="md" py="xs">
      <Group justify="space-between" gap="xs">
        <span>{children}</span>
        <BusyButton variant="default" onClick={() => queryClient.refetchQueries(failedQueries)} loading={refetching}>
          Try again
        </BusyButton>
      </Group>
    </Alert>
  )
}

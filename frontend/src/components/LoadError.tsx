import { type Query, useIsFetching, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { buttonClass } from '../lib/formStyles'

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
    <div role="alert" className="mb-2 flex flex-wrap items-center gap-2 text-sm text-danger-500">
      <p>{children}</p>
      <button
        onClick={() => queryClient.refetchQueries(failedQueries)}
        disabled={refetching}
        className={`bg-accent-600 ${buttonClass}`}
      >
        Try again
      </button>
    </div>
  )
}

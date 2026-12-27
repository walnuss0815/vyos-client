import { useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { ApiError } from '../lib/api'
import { useRefetchInterval } from '../store/refreshSettings'

/**
 * A query for the live state of something on the router. It refreshes with
 * the interval that the user has chosen, and after everything that changes
 * the configuration, see invalidateConfigQueries. With
 * `refetchInterval: false`, only the latter: for pages with a refresh button.
 *
 * If VyOS says that the service isn't configured, the query fails with an
 * error for isNotConfigured and pauses until the configuration changes.
 */
export function useLiveState<TData, TResult = TData>(options: UseQueryOptions<TData, Error, TResult>) {
  const sharedInterval = useRefetchInterval()
  const { refetchInterval = sharedInterval } = options
  return useQuery({
    ...options,
    meta: { live: true },
    refetchInterval: (query) => {
      if (isNotConfigured(query.state.error)) return false
      return typeof refetchInterval === 'function' ? refetchInterval(query) : refetchInterval
    },
  })
}

/** Whether the service has no state because it isn't configured. The backend
 * answers with this text, a proxy in between has others. */
export function isNotConfigured(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404 && error.message === 'not configured'
}

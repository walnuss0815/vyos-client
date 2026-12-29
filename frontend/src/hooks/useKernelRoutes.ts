import { useQueryClient } from '@tanstack/react-query'
import { getKernelRoutes } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The routes of a VRF, or with '' those of the router itself, that VyOS adds
 * past its routing service: those of failover routes whose check succeeds. */
export function useKernelRoutes(vrf: string, enabled: boolean) {
  const queryClient = useQueryClient()
  const queryKey = ['kernel-routes', vrf]
  const query = useLiveState({ queryKey, queryFn: () => getKernelRoutes(vrf), enabled })
  // After a commit, the last answer is from before it.
  const isOutdated = query.isFetching && queryClient.getQueryState(queryKey)?.isInvalidated
  return { routes: query.isError || isOutdated ? undefined : query.data?.routes, isError: query.isError }
}

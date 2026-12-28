import { useQueryClient } from '@tanstack/react-query'
import { getContainerStates, type ContainerState } from '../lib/vyosApi'
import { useContainerConfig } from './useContainerConfig'
import { useLiveState } from './useLiveState'

const queryKey = ['container-states']

/** The live state of the containers that should run on the router. */
export function useContainerStates() {
  const queryClient = useQueryClient()
  const config = useContainerConfig()
  const expected = config.containers.filter((container) => !container.disabled)
  const query = useLiveState({
    queryKey,
    queryFn: getContainerStates,
    enabled: expected.length > 0,
  })
  const { data, isError, isFetching } = query
  // After a commit, the last answer doesn't know a new container yet.
  const isOutdated = isFetching && queryClient.getQueryState(queryKey)?.isInvalidated

  /** Undefined if there is nothing to say: the container is disabled or only
   * queued, or its state isn't known. VyOS removes stopped containers, so one
   * that is missing isn't running. */
  function stateOf(name: string): ContainerState | 'missing' | undefined {
    if (!data || !expected.some((container) => container.name === name)) return
    return (
      data.containers.find((container) => container.name === name) ?? (isError || isOutdated ? undefined : 'missing')
    )
  }

  return { names: expected.map(({ name }) => name), stateOf, isError, config, query, isOutdated }
}

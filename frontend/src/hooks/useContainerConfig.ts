import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { parseContainerConfig } from '../lib/containerParse'
import { getConfigTree } from '../lib/vyosApi'

/** The containers on the router, without queued changes. For pages that
 * show or change the configuration, use useQueuedConfig instead. */
export function useContainerConfig() {
  const query = useQuery({
    queryKey: ['config-tree', 'container'],
    queryFn: () => getConfigTree(['container']),
  })

  const container = query.data?.data

  const config = useMemo(() => parseContainerConfig(container), [container])

  return { ...query, ...config }
}

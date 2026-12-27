import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { queuedConfig } from '../lib/queuedRows'
import { getConfigTree } from '../lib/vyosApi'
import { usePendingChangesStore } from '../store/pendingChanges'

/**
 * A part of the configuration, such as 'service' or 'protocols bgp', with
 * the queued changes: `rows` reads a list and `node` a single node from it,
 * see lib/queuedRows.ts. Everything that uses the same path shares one
 * request, and a commit refreshes it.
 */
export function useQueuedConfig(path: string) {
  const root = useMemo(() => path.split(' '), [path])
  const query = useQuery({
    queryKey: ['config-tree', ...root],
    queryFn: () => getConfigTree(root),
  })

  const tree = query.data?.data
  const changes = usePendingChangesStore((s) => s.changes)
  const config = useMemo(() => queuedConfig({ root, tree, changes }), [root, tree, changes])

  return { ...query, ...config, loaded: query.data !== undefined }
}

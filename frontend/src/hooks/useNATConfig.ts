import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { natRulePath, natStaticRulePath, parseNATConfig } from '../lib/natParse'
import { queuedRows } from '../lib/queuedRows'
import { getConfigTree } from '../lib/vyosApi'
import { usePendingChangesStore } from '../store/pendingChanges'

/**
 * Shared data source for the NAT pages (Source, Destination, Static):
 * fetches `nat` once (query key `['config-tree', 'nat']`, matching the
 * `['config-tree', ...]` prefix PendingChangesBar invalidates after a
 * commit) and derives the typed rules, including the queued changes, see
 * lib/queuedRows.ts.
 */
export function useNATConfig() {
  const query = useQuery({
    queryKey: ['config-tree', 'nat'],
    queryFn: () => getConfigTree(['nat']),
  })

  const tree = query.data?.data
  const changes = usePendingChangesStore((s) => s.changes)

  const rules = useMemo(() => {
    const nat = { root: ['nat'], tree, changes }
    return {
      sourceRules: queuedRows({
        ...nat,
        parse: (tree) => parseNATConfig(tree).sourceRules,
        path: ({ number }) => natRulePath('source', number),
      }),
      destinationRules: queuedRows({
        ...nat,
        parse: (tree) => parseNATConfig(tree).destinationRules,
        path: ({ number }) => natRulePath('destination', number),
      }),
      staticRules: queuedRows({
        ...nat,
        parse: (tree) => parseNATConfig(tree).staticRules,
        path: ({ number }) => natStaticRulePath(number),
      }),
    }
  }, [tree, changes])

  return { ...rules, loaded: query.data !== undefined, isError: query.isError }
}

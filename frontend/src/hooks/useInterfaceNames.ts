import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { parseInterfaceNames } from '../lib/interfaceParse'
import { queuedRows } from '../lib/queuedRows'
import { compareNames } from '../lib/sortable'
import { getConfigTree } from '../lib/vyosApi'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useInterfaces } from './useInterfaces'

/** The names to suggest for an interface: those on the router and those it
 * will have after the commit. Whatever can't be loaded is left out. */
export function useInterfaceNames(): string[] {
  const live = useInterfaces().data
  const configured = useQuery({
    queryKey: ['config-tree', 'interfaces'],
    queryFn: () => getConfigTree(['interfaces']),
  }).data?.data
  const changes = usePendingChangesStore((s) => s.changes)

  return useMemo(() => {
    const names = new Set(live?.map(({ name }) => name))
    const rows = queuedRows({
      root: ['interfaces'],
      tree: configured,
      changes,
      parse: parseInterfaceNames,
      path: (row) => row.path,
    })
    for (const { name, queued } of rows) {
      if (queued === 'deleted') names.delete(name)
      else names.add(name)
    }
    return [...names].sort(compareNames)
  }, [live, configured, changes])
}

import { useMemo } from 'react'
import { groupPath, parseGroups } from '../lib/firewallParse'
import type { GroupType } from '../lib/firewallTypes'
import { queuedRows } from '../lib/queuedRows'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useFirewallConfig } from './useFirewallConfig'

/** The firewall groups of one type that will exist after the commit. Empty
 * if they can't be loaded. */
export function useFirewallGroupNames(type: GroupType): string[] {
  const tree = useFirewallConfig().data?.data
  const changes = usePendingChangesStore((s) => s.changes)

  return useMemo(
    () =>
      queuedRows({
        root: ['firewall'],
        tree,
        changes,
        parse: parseGroups,
        path: (group) => groupPath(group.type, group.name),
      })
        .filter((group) => group.type === type && group.queued !== 'deleted')
        .map((group) => group.name),
    [tree, changes, type],
  )
}

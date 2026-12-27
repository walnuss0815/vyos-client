import { useMemo } from 'react'
import { groupPath, parseGroups } from '../lib/firewallParse'
import type { GroupType } from '../lib/firewallTypes'
import { useQueuedConfig } from './useQueuedConfig'

/** The firewall groups of one type that will exist after the commit. Empty
 * if they can't be loaded. */
export function useFirewallGroupNames(type: GroupType): string[] {
  const { rows } = useQueuedConfig('firewall')

  return useMemo(
    () =>
      rows(parseGroups, (group) => groupPath(group.type, group.name))
        .filter((group) => group.type === type && group.queued !== 'deleted')
        .map((group) => group.name),
    [rows, type],
  )
}

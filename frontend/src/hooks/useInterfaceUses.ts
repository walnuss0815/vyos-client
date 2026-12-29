import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { interfaceUses } from '../lib/interfaceUses'
import { applyChanges } from '../lib/queuedRows'
import { getConfigTree } from '../lib/vyosApi'
import { usePendingChangesStore } from '../store/pendingChanges'

const MAX_NAMED = 5

/** `warning` is for the deletion of interfaces that something else will still
 * use after the commit, such as one and its VLANs. There is none if the configuration can't be loaded, or
 * as long as it is `loading`. */
export function useInterfaceUses(): { warning: (...names: string[]) => string | undefined; loading: boolean } {
  const { data, isPending } = useQuery({ queryKey: ['config-tree'], queryFn: () => getConfigTree() })
  const changes = usePendingChangesStore((s) => s.changes)
  const config = useMemo(() => applyChanges(data?.data, changes), [data, changes])

  function warning(...names: string[]) {
    const uses = [...new Set(names.flatMap((name) => interfaceUses(config, name)))]
    if (uses.length === 0) return
    const rest = uses.length - MAX_NAMED
    const named = [...uses.slice(0, MAX_NAMED), ...(rest > 0 ? [`${rest} more`] : [])]
    return `Still used by ${new Intl.ListFormat('en').format(named)}. Change that too: it stops working, and VyOS can reject the commit or later ones.`
  }

  return { warning, loading: isPending }
}

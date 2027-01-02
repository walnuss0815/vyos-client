import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { bfdProfileUses } from '../lib/bfdForm'
import { applyChanges } from '../lib/queuedRows'
import { isFirstTry } from '../lib/queryState'
import { getConfigTree } from '../lib/vyosApi'
import { usePendingChangesStore } from '../store/pendingChanges'

const MAX_NAMED = 5

/** What to ask before a BFD profile is deleted or shut down, because the rest of
 * the configuration still uses it. If that is not known, it is asked in general.
 * `loading` is only the first try: a new one after a failure would close a
 * question that is open. */
export function useBfdProfileUses() {
  const query = useQuery({ queryKey: ['config-tree'], queryFn: () => getConfigTree() })
  const { data } = query
  const changes = usePendingChangesStore((s) => s.changes)
  const config = useMemo(() => applyChanges(data?.data, changes), [data, changes])
  const loading = isFirstTry(query)

  function warning(name: string, action: 'delete' | 'shut down') {
    const effect =
      action === 'delete'
        ? 'Change that too: it stops working, and VyOS can reject the commit or later ones.'
        : 'While the profile is shut down, their sessions stay down, and what relies on them can be lost.'
    if (data === undefined) {
      return `It is not known what still uses this profile, because the configuration could not be loaded. If something does: ${effect}`
    }
    const uses = [...new Set(bfdProfileUses(config, name))]
    if (uses.length === 0) return
    const rest = uses.length - MAX_NAMED
    const named = [...uses.slice(0, MAX_NAMED), ...(rest > 0 ? [`${rest} more`] : [])]
    return `Still used by ${new Intl.ListFormat('en').format(named)}. ${effect}`
  }

  return { warning, loading }
}

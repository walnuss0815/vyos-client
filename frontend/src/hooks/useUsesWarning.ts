import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { applyChanges } from '../lib/queuedRows'
import { isFirstTry } from '../lib/queryState'
import { getConfigTree } from '../lib/vyosApi'
import { usePendingChangesStore } from '../store/pendingChanges'

const MAX_NAMED = 5

/** `warning` is for the deletion of something that the rest of the
 * configuration will still use after the commit: `usesIn` finds what uses it.
 * If the configuration can't be loaded, it is not known, and the question is
 * general. `loading` is only the first try: a new one after a failure would
 * close a question that is open. */
export function useUsesWarning() {
  const query = useQuery({ queryKey: ['config-tree'], queryFn: () => getConfigTree() })
  const { data } = query
  const changes = usePendingChangesStore((s) => s.changes)
  const config = useMemo(() => applyChanges(data?.data, changes), [data, changes])

  function warning(usesIn: (config: unknown) => string[]) {
    if (data === undefined) {
      return 'It is not known what still uses this, because the configuration could not be loaded. If something does, it stops working, and VyOS can reject the commit or later ones.'
    }
    const uses = [...new Set(usesIn(config))]
    if (uses.length === 0) return
    const rest = uses.length - MAX_NAMED
    const named = [...uses.slice(0, MAX_NAMED), ...(rest > 0 ? [`${rest} more`] : [])]
    return `Still used by ${new Intl.ListFormat('en').format(named)}. Change that too: it stops working, and VyOS can reject the commit or later ones.`
  }

  return { warning, loading: isFirstTry(query) }
}

import { useMemo } from 'react'
import { childEntries } from '../lib/configTree'
import { useQueuedConfig } from './useQueuedConfig'

/** The flowtables that will exist after the commit. Empty if they can't be
 * loaded. */
export function useFlowtableNames(): string[] {
  const { node } = useQueuedConfig('firewall')

  return useMemo(
    () => node((firewall) => ({ names: childEntries(firewall, 'flowtable').map(([name]) => name) }), ['firewall']).names,
    [node],
  )
}

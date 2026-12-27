import { parseFirewallGroupUses, type FirewallGroupUse } from '../lib/firewallGroupUses'
import { useQueuedConfig } from './useQueuedConfig'

/** What will use each firewall group after the commit. */
export function useFirewallGroupUses(): { uses: FirewallGroupUse[]; loaded: boolean; isError: boolean } {
  const parts = {
    firewall: useQueuedConfig('firewall'),
    nat: useQueuedConfig('nat'),
    nat66: useQueuedConfig('nat66'),
    policy: useQueuedConfig('policy'),
    'load-balancing': useQueuedConfig('load-balancing'),
    system: useQueuedConfig('system'),
  }
  const after = Object.entries(parts).map(([name, { node }]) => [name, node((tree) => ({ tree }), [name]).tree])
  const all = Object.values(parts)

  return {
    uses: parseFirewallGroupUses(Object.fromEntries(after)),
    loaded: all.every(({ loaded }) => loaded),
    isError: all.some(({ isError }) => isError),
  }
}

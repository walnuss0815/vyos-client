import { useMemo } from 'react'
import { parseFirewallGroupUses, type FirewallGroupUse } from '../lib/firewallGroupUses'
import { useQueuedConfig } from './useQueuedConfig'

/** What will use each firewall group after the commit. */
export function useFirewallGroupUses(): { uses: FirewallGroupUse[]; loaded: boolean; isError: boolean } {
  const firewall = useQueuedConfig('firewall')
  const nat = useQueuedConfig('nat')
  const nat66 = useQueuedConfig('nat66')
  const policy = useQueuedConfig('policy')
  const loadBalancing = useQueuedConfig('load-balancing')
  const system = useQueuedConfig('system')
  const all = [firewall, nat, nat66, policy, loadBalancing, system]

  const uses = useMemo(() => {
    const after = (node: typeof firewall.node, name: string) => node((tree) => ({ tree }), [name]).tree
    return parseFirewallGroupUses({
      firewall: after(firewall.node, 'firewall'),
      nat: after(nat.node, 'nat'),
      nat66: after(nat66.node, 'nat66'),
      policy: after(policy.node, 'policy'),
      'load-balancing': after(loadBalancing.node, 'load-balancing'),
      system: after(system.node, 'system'),
    })
  }, [firewall.node, nat.node, nat66.node, policy.node, loadBalancing.node, system.node])

  return { uses, loaded: all.every(({ loaded }) => loaded), isError: all.some(({ isError }) => isError) }
}

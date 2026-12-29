import type { PolicyNode } from '../lib/policyParse'
import { policyUses } from '../lib/policyUses'
import { useUsesWarning } from './useUsesWarning'

/** `warning` is for the deletion of a list or route map that something else
 * will still use after the commit. */
export function usePolicyUses(node: PolicyNode) {
  const { warning, loading } = useUsesWarning()

  return { warning: (name: string) => warning((config) => policyUses(config, node, name)), loading }
}

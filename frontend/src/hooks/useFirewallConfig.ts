import { useMemo } from 'react'
import { groupPath, parseGroups, parseRulesets, parseZones, rulesetPath, zonePath } from '../lib/firewallParse'
import type { FirewallRuleset } from '../lib/firewallTypes'
import { useQueuedConfig } from './useQueuedConfig'

export const parseRulesetRows = (firewall: unknown): FirewallRuleset[] => parseRulesets(firewall, true)

/** Shared data source for the Firewall pages, with the queued changes. The
 * base and raw chains are always among the rulesets. */
export function useFirewallConfig() {
  const config = useQueuedConfig('firewall')
  const { rows, node } = config

  const derived = useMemo(
    () => ({
      zones: rows(parseZones, ({ name }) => zonePath(name)),
      groups: rows(parseGroups, ({ type, name }) => groupPath(type, name)),
      rulesets: rows(parseRulesetRows, (ruleset) => rulesetPath(ruleset)),
      /** The raw configuration as it will be after the commit. */
      after: node((firewall) => ({ firewall }), ['firewall']).firewall,
    }),
    [rows, node],
  )

  return { ...config, ...derived }
}

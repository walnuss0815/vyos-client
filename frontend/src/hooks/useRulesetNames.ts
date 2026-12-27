import { useMemo } from 'react'
import { parseRulesets, rulesetPath } from '../lib/firewallParse'
import type { FirewallFamily } from '../lib/firewallTypes'
import { useQueuedConfig } from './useQueuedConfig'

/** The custom firewall rulesets of one family that will exist after the
 * commit. Empty if they can't be loaded. */
export function useRulesetNames(family: FirewallFamily): string[] {
  const { rows } = useQueuedConfig('firewall')

  return useMemo(
    () =>
      rows(parseRulesets, rulesetPath)
        .filter((ruleset) => ruleset.kind === 'custom' && ruleset.family === family && ruleset.queued !== 'deleted')
        .map((ruleset) => ruleset.id),
    [rows, family],
  )
}

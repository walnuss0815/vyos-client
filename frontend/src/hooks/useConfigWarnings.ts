import { useMemo } from 'react'
import { evaluateConfigWarnings, type ConfigWarning } from '../lib/configWarnings'
import { parseRulesets } from '../lib/firewallParse'
import { parseUsers } from '../lib/systemParse'
import { useQueuedConfig } from './useQueuedConfig'
import { useServiceConfig } from './useServiceConfig'

/**
 * Runs the data-driven rules in lib/configWarningRules.json (via
 * lib/configWarnings.ts's evaluateConfigWarnings) over three
 * already-independently-fetched config areas (firewall/service/
 * system), for the persistent global banner
 * (components/ConfigWarningsBanner.tsx, wired into Layout.tsx so it's
 * visible from any page).
 *
 * Deliberately calls the same useServiceConfig/useQueuedConfig hooks
 * the Firewall/Service/System pages themselves use, rather than fetching or re-parsing anything of its own - each
 * uses its own `['config-tree', ...]` query key, so TanStack Query
 * dedupes/caches identically regardless of whether this hook or a
 * page component (or both, e.g. this one via Layout.tsx plus
 * SystemLayout's own pages) triggers the fetch first. This does mean
 * Layout.tsx (mounted for every authenticated page) now always keeps
 * these three config areas warm in cache, not just when their own
 * pages are visited - an intentional tradeoff for a banner that needs
 * to be evaluable everywhere.
 *
 * `isLoading` is true until all three have loaded at least once -
 * ConfigWarningsBanner.tsx uses it to avoid a flash of "no warnings"
 * before the underlying config has actually arrived. With `isError`, the
 * warnings about the parts that failed to load are missing.
 */
export function useConfigWarnings(): { warnings: ConfigWarning[]; isLoading: boolean; isError: boolean } {
  const firewall = useQueuedConfig('firewall')
  const firewallTree = firewall.data?.data
  const service = useServiceConfig()
  const system = useQueuedConfig('system')
  const systemTree = system.data?.data

  const isLoading = firewall.isLoading || service.isLoading || system.isLoading
  const isError = firewall.isError || service.isError || system.isError

  const warnings = useMemo<ConfigWarning[]>(
    () =>
      evaluateConfigWarnings({
        // A queued fix must not hide the warning before it is committed.
        rulesets: parseRulesets(firewallTree),
        ssh: service.ssh.committed,
        https: service.https.committed,
        snmp: service.snmp.committed,
        users: parseUsers(systemTree),
      }),
    [firewallTree, service.ssh, service.https, service.snmp, systemTree],
  )

  return { warnings, isLoading, isError }
}

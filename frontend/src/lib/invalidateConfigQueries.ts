import type { QueryClient } from '@tanstack/react-query'
import { useConfigVersionStore } from '../store/configVersion'

// Everything derived from the router's configuration: the parsed config
// trees (all under the ['config-tree', ...] prefix), the Config Tree
// page's set-commands view, the hostname/version, the certificate expiry
// list, and the history of commits.
const CONFIG_QUERY_KEYS = [['config-tree'], ['set-commands'], ['system-info'], ['pki-expiry'], ['revisions']]

/** Refetches every query that reflects the router's configuration, and every
 * live state (useLiveState) that is on the screen.
 * Call after anything that may have changed it: a commit, a revert when
 * a commit-confirm window runs out, a rollback, a restore or an import. */
export function invalidateConfigQueries(queryClient: QueryClient) {
  useConfigVersionStore.setState(({ version }) => ({ version: version + 1 }))
  // A first load that is still running can bring the state from before. Only
  // those with data are started again by the lines below.
  void queryClient.resetQueries({
    queryKey: ['config-tree'],
    predicate: ({ state }) => state.data === undefined && state.fetchStatus === 'fetching',
  })
  for (const queryKey of CONFIG_QUERY_KEYS) void queryClient.invalidateQueries({ queryKey })
  void queryClient.invalidateQueries({ predicate: (query) => query.meta?.live === true })
  forgetRuleHits(queryClient)
}

/** Drops the hits of rules (useRuleHits), also those that are being loaded:
 * VyOS resets the counters as soon as it applies a change. */
export function forgetRuleHits(queryClient: QueryClient) {
  void queryClient.resetQueries({ predicate: (query) => query.meta?.ruleHits === true })
}

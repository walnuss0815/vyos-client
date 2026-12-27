import { useCallback } from 'react'
import { parsePolicyEntries, policyPath, type PolicyNode } from '../lib/policyParse'
import { useQueuedConfig } from './useQueuedConfig'

/** Returns the names of the lists or route maps of a kind that will exist
 * after the commit. Empty if they can't be loaded. */
export function usePolicyNames(): (node: PolicyNode) => string[] {
  const { rows } = useQueuedConfig('policy')

  return useCallback(
    (node) =>
      rows(
        (policy) => parsePolicyEntries(policy, node),
        ({ name }) => policyPath(node, name),
      )
        .filter((entry) => entry.queued !== 'deleted')
        .map((entry) => entry.name),
    [rows],
  )
}

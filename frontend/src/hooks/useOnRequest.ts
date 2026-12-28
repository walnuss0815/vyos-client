import { useQuery, type QueryKey } from '@tanstack/react-query'

/**
 * For a LoadButton: a state that changes all the time and takes VyOS seconds.
 * It is only loaded with `refetch`, and dropped after a commit (see
 * forgetRuleHits) and when the page is left, because it is outdated then.
 */
export function useOnRequest<T>(queryKey: QueryKey, queryFn: () => Promise<T>) {
  return useQuery({ queryKey, queryFn, enabled: false, gcTime: 0, meta: { ruleHits: true } })
}

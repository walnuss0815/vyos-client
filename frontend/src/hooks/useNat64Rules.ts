import { useMemo } from 'react'
import { nat64RulePath, parseNat64Rules } from '../lib/nat64Form'
import { useQueuedConfig } from './useQueuedConfig'

/** The NAT64 rules with the queued changes. */
export function useNat64Rules() {
  const { rows, loaded, isError } = useQueuedConfig('nat64')
  const rules = useMemo(() => rows(parseNat64Rules, ({ number }) => nat64RulePath(number)), [rows])
  return { rules, loaded, isError }
}

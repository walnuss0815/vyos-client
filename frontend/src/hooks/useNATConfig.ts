import { useMemo } from 'react'
import { natRulePath, natStaticRulePath, parseNATConfig } from '../lib/natParse'
import { useQueuedConfig } from './useQueuedConfig'

/** Shared data source for the NAT pages: the rules with the queued changes. */
export function useNATConfig() {
  const { rows, loaded, isError } = useQueuedConfig('nat')

  const rules = useMemo(
    () => ({
      sourceRules: rows(
        (nat) => parseNATConfig(nat).sourceRules,
        ({ number }) => natRulePath('source', number),
      ),
      destinationRules: rows(
        (nat) => parseNATConfig(nat).destinationRules,
        ({ number }) => natRulePath('destination', number),
      ),
      staticRules: rows(
        (nat) => parseNATConfig(nat).staticRules,
        ({ number }) => natStaticRulePath(number),
      ),
    }),
    [rows],
  )

  return { ...rules, loaded, isError }
}

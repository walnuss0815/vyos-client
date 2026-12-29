import { useMemo } from 'react'
import { natKind, natRulePath, natStaticRulePath, parseNATConfig, parseNATRules } from '../lib/natParse'
import type { NATRuleKind } from '../lib/natTypes'
import { useQueuedConfig } from './useQueuedConfig'

/** The static NAT rules with the queued changes. */
export function useStaticNATRules() {
  const { rows, loaded, isError } = useQueuedConfig('nat')
  const rules = useMemo(
    () =>
      rows(
        (nat) => parseNATConfig(nat).staticRules,
        ({ number }) => natStaticRulePath(number),
      ),
    [rows],
  )
  return { rules, loaded, isError }
}

/** The source or destination rules of NAT or NAT66 with the queued changes. */
export function useNATRules(kind: NATRuleKind) {
  const { rows, loaded, isError } = useQueuedConfig(natKind(kind).root)
  const rules = useMemo(
    () =>
      rows(
        (tree) => parseNATRules(kind, tree),
        ({ number }) => natRulePath(kind, number),
      ),
    [rows, kind],
  )
  return { rules, loaded, isError }
}

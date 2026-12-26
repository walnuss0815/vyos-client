import NATStaticRuleList from '../../components/nat/NATStaticRuleList'
import LoadError from '../../components/LoadError'
import { useNATConfig } from '../../hooks/useNATConfig'

export default function StaticRulesPage() {
  const { staticRules, isLoading, isError } = useNATConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load NAT configuration.</LoadError>

  return <NATStaticRuleList rules={staticRules} isLoading={isLoading} />
}

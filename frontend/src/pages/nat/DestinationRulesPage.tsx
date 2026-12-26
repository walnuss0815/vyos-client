import NATRuleList from '../../components/nat/NATRuleList'
import LoadError from '../../components/LoadError'
import { useNATConfig } from '../../hooks/useNATConfig'

export default function DestinationRulesPage() {
  const { destinationRules, isLoading, isError } = useNATConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load NAT configuration.</LoadError>

  return <NATRuleList kind="destination" rules={destinationRules} isLoading={isLoading} />
}

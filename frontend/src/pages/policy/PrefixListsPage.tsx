import LoadState from '../../components/LoadState'
import PolicyListRuleForm from '../../components/policy/PolicyListRuleForm'
import PolicySection from '../../components/policy/PolicySection'
import type { Column } from '../../components/DataTable'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { parsePolicyListRule, type PolicyListRuleValues } from '../../lib/policyListForm'

const columns: Column<PolicyListRuleValues>[] = [
  { label: 'Prefix', render: (rule) => rule.prefix, mono: true },
  { label: 'Lengths', render: describeLengths, mono: true },
]

/** The lengths that match, if others than that of the prefix do. */
function describeLengths({ prefix, ge, le }: PolicyListRuleValues) {
  if (!ge && !le) return 'exact'
  return `${ge || prefix.split('/')[1]} to ${le || (prefix.includes(':') ? 128 : 32)}`
}

function nameError(name: string) {
  if (!/^[-_a-zA-Z0-9.]+$/.test(name)) return 'Use only letters, digits, dots, - and _.'
}

export default function PrefixListsPage() {
  const { loaded, isError } = useQueuedConfig('policy')
  const shared = {
    columns,
    parseRule: parsePolicyListRule,
    checkName: nameError,
    RuleForm: PolicyListRuleForm,
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load policy configuration.">
      <PolicySection node="prefix-list" kind="IPv4 prefix list" title="IPv4 prefix lists" {...shared} />
      <PolicySection node="prefix-list6" kind="IPv6 prefix list" title="IPv6 prefix lists" {...shared} />
    </LoadState>
  )
}

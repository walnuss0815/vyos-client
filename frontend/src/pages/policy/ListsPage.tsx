import type { Column } from '../../components/DataTable'
import LoadState from '../../components/LoadState'
import PolicyListRuleForm from '../../components/policy/PolicyListRuleForm'
import PolicySection from '../../components/policy/PolicySection'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { parsePolicyListRule, type PolicyListRuleValues } from '../../lib/policyListForm'

const columns: Column<PolicyListRuleValues>[] = [{ label: 'Expression', render: (rule) => rule.regex, mono: true }]

const noSpaces = (name: string) => (/\s/.test(name) ? "Can't contain spaces." : undefined)
const simpleName = (name: string) =>
  /^[-_a-zA-Z0-9]+$/.test(name) ? undefined : 'Use only letters, digits, - and _.'

const LISTS = [
  {
    node: 'as-path-list',
    kind: 'AS path list',
    title: 'AS paths',
    help: 'Matches BGP routes by the networks (autonomous systems) they went through.',
    checkName: noSpaces,
  },
  {
    node: 'community-list',
    kind: 'community list',
    title: 'Communities',
    help: 'Matches BGP routes by the marks that routers put on them, such as 64512:100.',
    checkName: noSpaces,
  },
  {
    node: 'extcommunity-list',
    kind: 'extended community list',
    title: 'Extended communities',
    help: 'Matches BGP routes by marks with a type, such as the route targets of VPNs.',
    checkName: simpleName,
  },
  {
    node: 'large-community-list',
    kind: 'large community list',
    title: 'Large communities',
    help: 'Matches BGP routes by marks with three numbers, such as 64512:1:1.',
    checkName: simpleName,
  },
] as const

export default function ListsPage() {
  const { rows, loaded, isError } = useQueuedConfig('policy')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load policy configuration.">
      {LISTS.map((list) => (
        <PolicySection
          key={list.node}
          {...list}
          rows={rows}
          columns={columns}
          parseRule={parsePolicyListRule}
          RuleForm={PolicyListRuleForm}
        />
      ))}
    </LoadState>
  )
}

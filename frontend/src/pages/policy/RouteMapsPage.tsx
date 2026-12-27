import type { Column } from '../../components/DataTable'
import LoadState from '../../components/LoadState'
import PolicySection from '../../components/policy/PolicySection'
import RouteMapRuleForm from '../../components/policy/RouteMapRuleForm'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { parseRouteMapRule, type RouteMapRule } from '../../lib/routeMapForm'

const columns: Column<RouteMapRule>[] = [
  { label: 'Matches', render: describeMatch },
  { label: 'Changes', render: describeChanges },
  { label: 'Then', render: describeNext },
]

function describeMatch(rule: RouteMapRule) {
  return (
    list([
      ['prefix list', rule.matchPrefixList],
      ['IPv6 prefix list', rule.matchPrefixList6],
      ['AS path list', rule.matchAsPath],
      ['community list', rule.matchCommunity && rule.matchCommunity + (rule.matchCommunityExactly ? ' exactly' : '')],
      ['from', rule.matchProtocol],
      ['metric', rule.matchMetric],
      ['local preference', rule.matchLocalPreference],
      ['tag', rule.matchTag],
      ['other conditions', rule.otherMatch],
    ]) || 'all routes'
  )
}

function describeChanges(rule: RouteMapRule) {
  return (
    list([
      ['metric', rule.setMetric],
      ['local preference', rule.setLocalPreference],
      ['weight', rule.setWeight],
      ['origin', rule.setOrigin],
      ['tag', rule.setTag],
      ['prepend AS', rule.setAsPathPrepend],
      ['remove AS', rule.setAsPathExclude],
      ['add community', rule.addCommunities.join(' ')],
      ['replace communities with', rule.replaceCommunities.join(' ')],
      ['remove community list', rule.removeCommunityList],
      ['remove all communities', rule.removeCommunities],
      ['other changes', rule.otherSet],
    ]) || 'none'
  )
}

function describeNext(rule: RouteMapRule) {
  return list([
    ['check route map', rule.call],
    ['go to rule', rule.goto],
    ['next rule', rule.next],
  ])
}

/** Those that are set, such as "metric 100, other conditions". */
function list(parts: [label: string, value: string | boolean][]) {
  return parts
    .filter(([, value]) => value)
    .map(([label, value]) => (value === true ? label : `${label} ${value}`))
    .join(', ')
}

function nameError(name: string) {
  if (!/^[-_a-zA-Z0-9][-\w.+]*$/.test(name)) return 'Use only letters, digits, dots, +, - and _.'
}

export default function RouteMapsPage() {
  const { rows, loaded, isError } = useQueuedConfig('policy')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load policy configuration.">
      <PolicySection
        node="route-map"
        kind="route map"
        rows={rows}
        columns={columns}
        parseRule={parseRouteMapRule}
        checkName={nameError}
        RuleForm={RouteMapRuleForm}
      />
    </LoadState>
  )
}

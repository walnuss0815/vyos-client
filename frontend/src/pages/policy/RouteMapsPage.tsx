import type { Column } from '../../components/DataTable'
import LoadState from '../../components/LoadState'
import PolicySection from '../../components/policy/PolicySection'
import RouteMapRuleForm from '../../components/policy/RouteMapRuleForm'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import type { PolicyRule } from '../../lib/policyParse'
import type { Queued } from '../../lib/queuedRows'
import { jumpOf, parseRouteMapRule, type RouteMapRule } from '../../lib/routeMapForm'
import { describeChanges, describeMatch, describeNext } from '../../lib/routeMapSummary'

const columns = (rules: Queued<RouteMapRule & PolicyRule>[]): Column<RouteMapRule & PolicyRule>[] => [
  { label: 'Matches', render: describeMatch },
  { label: 'Changes', render: describeChanges },
  { label: 'Then', render: (rule) => describeNext(rule, rules) },
]

/** A moved rule gets a new number, and nobody but the user knows where the
 * others should go on then. */
function moveError(rules: (RouteMapRule & PolicyRule)[]) {
  const jumping = rules.find((rule) => jumpOf(rule)?.rule)
  if (jumping) {
    return `Rule ${jumping.number} goes on with rule ${jumpOf(jumping)?.rule}. Moving rules changes their numbers: remove that first, and set it again afterwards.`
  }
}

function nameError(name: string) {
  if (!/^[-_a-zA-Z0-9][-\w.+]*$/.test(name)) return 'Use only letters, digits, dots, +, - and _.'
}

export default function RouteMapsPage() {
  const { loaded, isError } = useQueuedConfig('policy')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load policy configuration.">
      <PolicySection
        node="route-map"
        kind="route map"
        columns={columns}
        checkMove={moveError}
        parseRule={parseRouteMapRule}
        checkName={nameError}
        RuleForm={RouteMapRuleForm}
      />
    </LoadState>
  )
}

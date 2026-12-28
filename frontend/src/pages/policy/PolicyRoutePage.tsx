import { Alert, Badge, Text } from '@mantine/core'
import { Navigate, useParams } from 'react-router-dom'
import EntryPage from '../../components/EntryPage'
import RuleList from '../../components/firewall/RuleList'
import LoadState from '../../components/LoadState'
import PolicyRouteFields from '../../components/policy/PolicyRouteFields'
import PolicyTables from '../../components/policy/PolicyTables'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRoutingTables } from '../../hooks/useRoutingTables'
import { rulesetPath, rulesetTitle } from '../../lib/firewallParse'
import { FAMILY_LABELS, type FirewallFamily, type FirewallRule } from '../../lib/firewallTypes'
import {
  blankPolicyRoute,
  deletePolicyWarning,
  parsePolicyRoutes,
  policyRouteRef,
  policyRouteToOps,
  ruleTarget,
  type PolicyRoute,
  type PolicyRouteSettings,
} from '../../lib/policyRoutes'
import { tableLabel } from '../../lib/routingTables'

const LOCKOUT = 'you can lose access to this app. Use Safe apply for the commit.'

export default function PolicyRoutePage() {
  const { family, name = '' } = useParams()
  if (family !== 'ipv4' && family !== 'ipv6') return <Navigate to="/policy/routes" replace />
  // Another policy is another page: nothing typed must carry over.
  return <PolicyPage key={`${family} ${name}`} family={family} name={name} />
}

function PolicyPage({ family, name }: { family: FirewallFamily; name: string }) {
  const { rows, node, loaded, isError } = useQueuedConfig('policy')
  const interfaces = useQueuedConfig('interfaces').data?.data
  const { connection } = useConnectionWarnings(interfaces)
  const { tables, stateOf, vrfOf } = useRoutingTables()

  const ref = policyRouteRef({ family, name })
  const isThis = (policy: PolicyRoute) => policy.family === family && policy.name === name
  const policy = rows(parsePolicyRoutes, (other) => rulesetPath(policyRouteRef(other))).find(isThis)
  const { committed } = node((config) => ({ policy: parsePolicyRoutes(config).find(isThis) }), rulesetPath(ref))

  function describeTarget(rule: FirewallRule) {
    const { table, vrf } = ruleTarget(rule)
    if (!table && !vrf) return
    const isEmpty = table && table !== 'main' && !vrfOf(table) && stateOf(table, family) === 'empty'
    return (
      <>
        <Text span size="xs" ff="text">
          {table ? `table ${tableLabel(table, tables)}` : `VRF ${vrf}`}
        </Text>
        {isEmpty && <Badge color="yellow">No routes</Badge>}
      </>
    )
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load policy configuration.">
      <EntryPage
        back={{ to: '/policy/routes', label: 'Policy routes' }}
        kind={`${FAMILY_LABELS[family]} policy route`}
        name={name}
        row={policy}
        path={rulesetPath(ref)}
        warning={policy && deletePolicyWarning(policy)}
        badges={<Badge>{FAMILY_LABELS[family]}</Badge>}
      >
        {(row) => {
          const own = row.interfaces.map(connection).find(Boolean)
          return (
            <>
              {row.interfaces.length === 0 ? (
                <Alert color="yellow" mb="md" py="xs">
                  This policy does nothing yet: choose the interfaces that the traffic comes in through.
                </Alert>
              ) : (
                <Alert color="yellow" mb="md" py="xs">
                  {own ? `${own} If` : `If you reach this app through ${row.interfaces.join(' or ')}, and`} a rule
                  drops your traffic, or sends it to a table without a way to this app, {LOCKOUT}
                </Alert>
              )}
              <Section title="Settings">
                <SettingsForm
                  target={rulesetTitle(ref)}
                  saved={settingsOf(row)}
                  committed={settingsOf(committed.policy)}
                  toOps={(before, after) => policyRouteToOps(ref, before, after)}
                >
                  {(form) => <PolicyRouteFields {...form} />}
                </SettingsForm>
              </Section>
              <RuleList
                rulesetRef={ref}
                deleted={row.queued === 'deleted'}
                lockout={
                  own
                    ? {
                        edit: `${own} If this rule catches your traffic, ${LOCKOUT}`,
                        delete: `${own} If this rule makes an exception for your traffic, ${LOCKOUT}`,
                      }
                    : undefined
                }
                describeTarget={describeTarget}
              />
              <PolicyTables policy={row} />
            </>
          )
        }}
      </EntryPage>
    </LoadState>
  )
}

const settingsOf = (policy: PolicyRouteSettings = blankPolicyRoute()): PolicyRouteSettings => ({
  description: policy.description,
  interfaces: policy.interfaces,
  defaultLog: policy.defaultLog,
})

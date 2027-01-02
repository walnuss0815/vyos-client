import { Alert, Badge, Text } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import EntryPage from '../../components/EntryPage'
import RuleList from '../../components/firewall/RuleList'
import LoadState from '../../components/LoadState'
import PolicyRouteFields from '../../components/policy/PolicyRouteFields'
import PolicyTables from '../../components/policy/PolicyTables'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import { useLiveState } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRoutingTables } from '../../hooks/useRoutingTables'
import { isFirstTry } from '../../lib/queryState'
import { rulesetPath, rulesetTitle } from '../../lib/firewallParse'
import { FAMILY_LABELS, type FirewallFamily, type FirewallRule } from '../../lib/firewallTypes'
import {
  blankPolicyRoute,
  deletePolicyWarning,
  parsePolicyRoutes,
  policyRouteRef,
  policyCovers,
  policyRouteToOps,
  ruleTarget,
  type PolicyRoute,
  type PolicyRouteSettings,
} from '../../lib/policyRoutes'
import { tableLabel } from '../../lib/routingTables'
import { getAccessAddresses } from '../../lib/vyosApi'

const UNKNOWN = "The app can't tell which interface you are connected through."
const LOCKOUT = 'you can lose access to this app. Use Safe apply for the commit.'

export default function PolicyRoutePage() {
  const { family, name = '' } = useParams()
  if (family !== 'ipv4' && family !== 'ipv6') return <Navigate to="/policy/routes" replace />
  // Another policy is another page: nothing typed must carry over.
  return <PolicyPage key={`${family} ${name}`} family={family} name={name} />
}

function PolicyPage({ family, name }: { family: FirewallFamily; name: string }) {
  const { rows, node, loaded, isError } = useQueuedConfig('policy')
  const interfacesQuery = useQueuedConfig('interfaces')
  const interfaces = interfacesQuery.data?.data
  // Where the packets of the user come in decides, not the address in the address bar: the router answers on all of its
  // addresses. Only a route that is certain counts, and not behind a proxy.
  const access = useLiveState({ queryKey: ['access-addresses'], queryFn: getAccessAddresses, refetchInterval: false })
  const { tables, stateOf, vrfOf } = useRoutingTables()

  const ref = policyRouteRef({ family, name })
  const isThis = (policy: PolicyRoute) => policy.family === family && policy.name === name
  const policy = rows(parsePolicyRoutes, (other) => rulesetPath(policyRouteRef(other))).find(isThis)
  const { committed } = node((config) => ({ policy: parsePolicyRoutes(config).find(isThis) }), rulesetPath(ref))

  // Not knowing how the user is connected is no reason to ask nothing.
  const clientInterface = access.data?.proxied ? undefined : access.data?.clientInterface
  /** What the questions start with, or undefined if the policy can't matter for the user. */
  function connectionOf(policyInterfaces: string[]) {
    if (policyInterfaces.length === 0) return
    if (!clientInterface) return UNKNOWN
    if (policyCovers(policyInterfaces, clientInterface, interfaces)) {
      return `You are connected to this app through ${clientInterface}.`
    }
  }
  function lockoutOf(through?: string) {
    if (!through) return
    return {
      edit: `${through} If this rule catches your traffic, ${LOCKOUT}`,
      delete: `${through} If this rule makes an exception for your traffic, ${LOCKOUT}`,
    }
  }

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
        {(row) => (
          // Without an interface, the settings are the next step. The order is decided once: a form that moves
          // while it is used loses the focus.
          <SettingsFirst noInterface={row.interfaces.length === 0}>
            {(settingsFirst) => {
              const through = connectionOf(row.interfaces)
              const noInterface = row.interfaces.length === 0
              const settings = (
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
              )
              return (
                <>
                  {noInterface ? (
                    <Alert color="yellow" mb="md" py="xs">
                      This policy does nothing yet: choose the interfaces that the traffic comes in through.
                    </Alert>
                  ) : (
                    through && (
                      <Alert color="yellow" mb="md" py="xs">
                        {through} If a rule drops your traffic, or sends it to a table without a way to this app,{' '}
                        {LOCKOUT}
                      </Alert>
                    )
                  )}
                  {settingsFirst && settings}
                  <RuleList
                    rulesetRef={ref}
                    deleted={row.queued === 'deleted'}
                    // Which of the rules can lock the user out depends on both.
                    loading={isFirstTry(interfacesQuery) || isFirstTry(access)}
                    lockout={lockoutOf(through)}
                    describeTarget={describeTarget}
                  />
                  <PolicyTables policy={row} />
                  {!settingsFirst && settings}
                </>
              )
            }}
          </SettingsFirst>
        )}
      </EntryPage>
    </LoadState>
  )
}

/** Keeps the order of what the page shows from when it opened. */
function SettingsFirst({ noInterface, children }: { noInterface: boolean; children: (first: boolean) => ReactNode }) {
  const [first] = useState(noInterface)
  return children(first)
}

const settingsOf = (policy: PolicyRouteSettings = blankPolicyRoute()): PolicyRouteSettings => ({
  description: policy.description,
  interfaces: policy.interfaces,
  defaultLog: policy.defaultLog,
})

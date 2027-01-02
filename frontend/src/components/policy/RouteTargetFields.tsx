import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { useRoutingTables } from '../../hooks/useRoutingTables'
import { useVrfNames } from '../../hooks/useVrfNames'
import { numberError } from '../../lib/fieldChecks'
import type { RuleFormValues } from '../../lib/firewallRuleForm'
import type { FirewallFamily, FirewallRule } from '../../lib/firewallTypes'
import { keptEntries } from '../../lib/formFields'
import { catchesLocalNetworks, usesMainTable } from '../../lib/policyRoutes'
import type { Queued } from '../../lib/queuedRows'
import { tableLabel, TABLE_STATES } from '../../lib/routingTables'
import Fieldset from '../Fieldset'
import SuggestField from '../SuggestField'

interface RouteTargetFieldsProps {
  family: FirewallFamily
  values: RuleFormValues
  onChange: (values: Partial<RuleFormValues>) => void
  isNew: boolean
  number: string
  /** All rules of the policy. */
  rules: Queued<FirewallRule>[]
  submitted: boolean
}

/** Where a rule of a policy route sends the traffic. */
export default function RouteTargetFields({
  family,
  values,
  onChange,
  isNew,
  number,
  rules,
  submitted,
}: RouteTargetFieldsProps) {
  const { loaded, tables, stateOf, vrfOf, hasVrfs } = useRoutingTables()
  const vrfNames = useVrfNames()
  const table = values.setTable.trim()
  const vrf = values.setVrf.trim()
  const others = keptEntries(rules).filter((rule) => rule.number !== number)
  const doesNothing =
    ![table, vrf, values.action, values.setMark, values.setConnectionMark, values.setDscp, values.setTcpMss].some(
      (value) => value.trim(),
    ) && !values.log

  function describeTable() {
    if (!loaded || !table || tableError) return
    if (table === 'main') return 'The normal routes.'
    const owner = vrfOf(table)
    if (owner) return `This is the table of the VRF ${owner}.`
    const state = stateOf(table, family)
    return `Table ${tableLabel(table, tables)}. ${TABLE_STATES[state]}.${state === 'empty' ? ' You can add a route below the rules afterwards.' : ''}`
  }

  const tableError =
    (table && table !== 'main' && numberError(table, 1, 200) && 'Enter a number from 1 to 200, or main.') ||
    (table && vrf && "Can't be combined with a VRF.") ||
    (isNew && submitted && doesNothing && 'Enter a table, or choose something else for the rule to do.')

  return (
    <Fieldset legend="Route with">
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SuggestField
            label="Routing table"
            placeholder="none"
            suggestions={[...keptEntries(tables).map((other) => other.number), 'main']}
            value={values.setTable}
            onChange={(setTable) => onChange({ setTable })}
            error={tableError}
            hint="Matching traffic takes the routes of this table, such as the one of a VPN. main stands for the normal routes."
          />
          <SuggestField
            label="VRF"
            placeholder="none"
            suggestions={['default', ...vrfNames]}
            value={values.setVrf}
            onChange={(setVrf) => onChange({ setVrf })}
            hint="Takes the routes of this VRF instead of a table."
          />
        </SimpleGrid>
        {describeTable() && (
          <Text size="xs" c="dimmed">
            {describeTable()}
          </Text>
        )}
        {catchesLocalNetworks(values, number, others) && (
          <Alert color="yellow" py="xs">
            This rule also catches traffic to your other local networks{hasVrfs && ' and to the router itself'}, which
            then can&apos;t be reached. Enter them as the destination with ! in front, such as{' '}
            {family === 'ipv6' ? '!fd00::/8' : '!192.168.0.0/16'}, or add a rule before this one with
            them as the destination and the action accept.
          </Alert>
        )}
        {hasVrfs && usesMainTable(values) && (
          <Alert color="yellow" py="xs">
            Because this router has VRFs, traffic to the router itself doesn&apos;t arrive with this rule, for example to
            its DNS server or this app. For exceptions, use the action accept without a table.
          </Alert>
        )}
      </Stack>
    </Fieldset>
  )
}

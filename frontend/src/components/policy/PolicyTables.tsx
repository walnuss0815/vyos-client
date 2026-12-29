import { Anchor, Badge, Button, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useRoutingTables } from '../../hooks/useRoutingTables'
import { keptEntries } from '../../lib/formFields'
import { ruleTarget, type PolicyRoute } from '../../lib/policyRoutes'
import { tableLabel, TABLE_STATES } from '../../lib/routingTables'
import { compareNames } from '../../lib/sortable'
import { DEFAULT_ROUTES, describePaths, isDefaultRoute } from '../../lib/staticRouteForm'
import DataTable from '../DataTable'
import LoadError from '../LoadError'
import StaticRouteForm from '../routing/StaticRouteForm'
import Section from '../Section'

/** The routing tables that the rules of a policy route point to. */
export default function PolicyTables({ policy }: { policy: PolicyRoute }) {
  const { family } = policy
  const { loaded, isError, tables, routesOf, stateOf, vrfOf } = useRoutingTables()
  const [adding, setAdding] = useState<string>()

  const rules = policy.rules.map((rule) => ({ number: rule.number, table: ruleTarget(rule).table }))
  const used = [...new Set(rules.map(({ table }) => table))]
    .filter((table) => table !== '' && table !== 'main')
    .sort(compareNames)
  if (used.length === 0) return null
  if (!loaded) return isError && <LoadError>Failed to load the routing tables.</LoadError>

  return (
    <Section
      title="Routing tables"
      help="Where the rules send the traffic. What a table has no route for takes the normal route, as if there was no rule."
    >
      <DataTable
        rows={used.map((number) => ({ number }))}
        rowKey={({ number }) => number}
        columns={[
          {
            label: 'Table',
            render: ({ number }) => (
              <Anchor component={Link} to={`/protocols/static/${number}`} inherit>
                {tableLabel(number, tables)}
              </Anchor>
            ),
          },
          {
            label: 'Rules',
            render: ({ number }) =>
              rules
                .filter(({ table }) => table === number)
                .map((rule) => rule.number)
                .join(', '),
            mono: true,
          },
          {
            label: 'Routes',
            render: ({ number }) =>
              keptEntries(routesOf(number, family)).map((route) => (
                <span key={route.destination} className="block">
                  {route.destination}: {describePaths(route).join(', ')}
                </span>
              )),
            mono: true,
          },
          {
            label: 'What happens',
            render: ({ number }) => {
              const vrf = vrfOf(number)
              return vrf ? `This is the table of the VRF ${vrf}` : TABLE_STATES[stateOf(number, family)]
            },
          },
        ]}
        badges={({ number }) =>
          !vrfOf(number) && stateOf(number, family) === 'empty' && <Badge color="yellow">No routes</Badge>
        }
        actions={({ number }) => (
          <Button
            size="compact-sm"
            variant="default"
            aria-label={`Add route to table ${number}`}
            onClick={() => setAdding(number)}
          >
            Add route
          </Button>
        )}
        empty=""
      />
      <Text size="xs" c="dimmed" mt="xs">
        For the internet through a second line or a VPN, its interface usually also needs a source NAT rule, and the
        firewall has to allow the traffic. A WireGuard peer needs {DEFAULT_ROUTES[family]} as an allowed address. If
        source validation is strict, the router drops the answers.
      </Text>
      {adding && (
        <StaticRouteForm
          base={['protocols']}
          family={family}
          place={` in table ${adding}`}
          table={adding}
          suggested={
            routesOf(adding, family).some(({ destination }) => isDefaultRoute(destination)) ? '' : DEFAULT_ROUTES[family]
          }
          routes={routesOf(adding, family)}
          failover={[]}
          onClose={() => setAdding(undefined)}
        />
      )}
    </Section>
  )
}

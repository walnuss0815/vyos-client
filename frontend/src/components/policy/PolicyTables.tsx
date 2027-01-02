import { Alert, Anchor, Badge } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRoutingTables } from '../../hooks/useRoutingTables'
import { asString, child, entriesOf } from '../../lib/configTree'
import { GLOBAL_OPTIONS_PATH } from '../../lib/firewallGlobalOptions'
import { keptEntries } from '../../lib/formFields'
import { ruleTarget, type PolicyRoute } from '../../lib/policyRoutes'
import { tableLabel, TABLE_STATES } from '../../lib/routingTables'
import { compareNames } from '../../lib/sortable'
import { DEFAULT_ROUTES, describePaths, isDefaultRoute } from '../../lib/staticRouteForm'
import DataTable from '../DataTable'
import LoadError from '../LoadError'
import RowAction from '../RowAction'
import StaticRouteForm from '../routing/StaticRouteForm'
import Section from '../Section'

/** The interfaces of a type with their VLANs, such as eth1 and eth1.20, and eth1.100.200 for a VLAN in a VLAN. */
function withVlans(prefix: string, list: unknown): [string, unknown][] {
  return entriesOf(list).flatMap(([name, iface]) => [
    [prefix + name, iface] as [string, unknown],
    ...['vif', 'vif-s', 'vif-c'].flatMap((kind) => withVlans(`${prefix}${name}.`, child(iface, kind))),
  ])
}

/** The routing tables that the rules of a policy route point to. */
export default function PolicyTables({ policy }: { policy: PolicyRoute }) {
  const { family } = policy
  const { loaded, isError, tables, routesOf, stateOf, vrfOf } = useRoutingTables()
  const { node } = useQueuedConfig('firewall')
  const interfaces = useQueuedConfig('interfaces')
  const { isStrict } = node(
    (firewall) => ({
      isStrict: asString(child(child(firewall, 'global-options'), family === 'ipv4' ? 'source-validation' : 'ipv6-source-validation')) === 'strict',
    }),
    GLOBAL_OPTIONS_PATH,
  )
  const [adding, setAdding] = useState<string>()

  const rules = policy.rules.map((rule) => ({ number: rule.number, table: ruleTarget(rule).table }))
  const used = [...new Set(rules.map(({ table }) => table))]
    .filter((table) => table !== '' && table !== 'main')
    .sort(compareNames)
  if (used.length === 0) return null
  if (!loaded) return isError && <LoadError>Failed to load the routing tables.</LoadError>

  // It can be set for the interface that the answers come back through as well. A route with a next hop but no
  // interface can leave through any of them.
  const routes = used.flatMap((number) => keptEntries(routesOf(number, family)))
  const uplinks = new Set(routes.flatMap(({ nextHops, interfaces: direct }) => [...nextHops.map(({ interface: name }) => name), ...direct.map(({ via }) => via)]))
  const leavesAnywhere = routes.some(({ nextHops }) => nextHops.some(({ interface: name }) => !name))
  const isStrictInterface = entriesOf(interfaces.data?.data)
    .flatMap(([, type]) => withVlans('', type))
    .some(
      ([name, iface]) =>
        (leavesAnywhere || uplinks.has(name)) &&
        asString(child(child(iface, family === 'ipv4' ? 'ip' : 'ipv6'), 'source-validation')) === 'strict',
    )

  return (
    <Section
      title="Routing tables"
      help="Where the rules send the traffic. A second line or a VPN usually also needs a source NAT rule and a firewall rule."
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
          <RowAction kind="add" label="Add route to" target={`table ${number}`} onClick={() => setAdding(number)} />
        )}
        empty=""
      />
      {(isStrict || isStrictInterface) && (
        <Alert color="yellow" py="xs" mt="xs">
          Source validation is strict, so the router drops the answers that come back through another interface.
        </Alert>
      )}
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

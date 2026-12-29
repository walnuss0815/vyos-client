import { Anchor, Badge, Button, Group, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import FailoverRouteForm from '../../components/routing/FailoverRouteForm'
import VrfScope from '../../components/routing/VrfScope'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useKernelRoutes } from '../../hooks/useKernelRoutes'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { asString, child } from '../../lib/configTree'
import {
  describeGateway,
  failoverRoutePath,
  interfaceOf,
  orderOf,
  parseFailoverRoutes,
  unroutedTargets,
  type FailoverGateway,
  type FailoverRoute,
} from '../../lib/failoverRouteForm'
import { keptEntries } from '../../lib/formFields'
import { defaultRouteInterfaces, interfaceNode } from '../../lib/interfaceParse'
import { compareNames } from '../../lib/sortable'
import { DEFAULT_ROUTES, isDefaultRoute, parseStaticRoutes, staticRoutePath } from '../../lib/staticRouteForm'

export default function FailoverPage() {
  return (
    <>
      <Text size="sm" mb="md">
        Sends everything over the first gateway whose check succeeds, and over the next one when it fails. To use several
        lines at the same time, use{' '}
        <Anchor component={Link} to="/load-balancing/wan" inherit>
          WAN load balancing
        </Anchor>{' '}
        instead. Each line to the internet also needs its own{' '}
        <Anchor component={Link} to="/nat/source" inherit>
          source NAT rule
        </Anchor>
        .
      </Text>
      <VrfScope>{(base, vrf) => <FailoverRoutes base={base} vrf={vrf} />}</VrfScope>
    </>
  )
}

function FailoverRoutes({ base, vrf }: { base: string[]; vrf: string }) {
  const { rows, data, loaded, isError } = useQueuedConfig(base.join(' '))
  const interfaces = useQueuedConfig('interfaces')
  const live = useInterfaces().data
  const [form, setForm] = useState<{ route?: FailoverRoute }>()

  const routes = rows(parseFailoverRoutes, ({ destination }) => failoverRoutePath(base, destination))
  const staticRoutes = keptEntries(
    rows(
      (protocols) => parseStaticRoutes(protocols, 'ipv4'),
      ({ destination }) => staticRoutePath(base, 'ipv4', destination),
    ),
  )
  const networks = Object.fromEntries(
    (live ?? []).map(({ name, addresses }) => [
      name,
      addresses.map(({ address, prefixLen }) => `${address}/${prefixLen}`),
    ]),
  )
  const unrouted = (route: FailoverRoute) => unroutedTargets({ ...route, base, staticRoutes, networks })

  const { names: defaultRoutes } = interfaces.node(
    (tree) => ({
      names: defaultRouteInterfaces(tree).filter(
        (name) => (asString(child(interfaceNode(name, tree), 'vrf')) ?? '') === vrf,
      ),
    }),
    ['interfaces'],
  )

  /** What the router uses if no gateway answers, if that is certain. */
  function fallback(destination: string) {
    if (staticRoutes.some((route) => route.destination === destination)) return 'the static route'
    if (!isDefaultRoute(destination)) return 'a route to a larger network, if there is one'
    if (defaultRoutes.length > 0) return `the default route of ${defaultRoutes.join(', ')}`
    return interfaces.loaded ? 'no default route, unless a routing protocol has one' : ''
  }

  const committed = parseFailoverRoutes(data?.data)
  const kernel = useKernelRoutes(vrf, committed.length > 0)

  /** Undefined for a gateway that is not on the router like this. */
  function stateOf(destination: string, gateway: FailoverGateway) {
    const name = interfaceOf(gateway)
    const isSame = (other: FailoverGateway) =>
      other.source === gateway.source &&
      other.via === gateway.via &&
      orderOf(other) === orderOf(gateway) &&
      interfaceOf(other) === name
    const onRouter = committed.find((route) => route.destination === destination)?.gateways.some(isSame)
    if (!kernel.routes || !onRouter) return
    const route = kernel.routes.find(
      (route) =>
        route.prefix === destination &&
        route.interface === name &&
        route.metric === orderOf(gateway) &&
        (gateway.source === 'dhcp-interface' || route.gateway === gateway.via),
    )
    if (!route) return { label: 'Not available', color: 'red' }
    return route.selected ? { label: 'In use', color: 'green' } : { label: 'Ready', color: 'blue' }
  }

  const columns: Column<FailoverRoute>[] = [
    {
      label: 'Destination',
      render: ({ destination }) => destination,
      compare: (a, b) => compareNames(a.destination, b.destination),
      mono: true,
    },
    {
      label: 'Gateways in order',
      render: ({ destination, gateways }) => (
        <Stack gap={4}>
          {gateways.map((gateway) => {
            const state = stateOf(destination, gateway)
            return (
              <Group key={`${gateway.source} ${gateway.via}`} gap={6} wrap="nowrap" align="flex-start">
                {state && <Badge color={state.color} miw="max-content">{state.label}</Badge>}
                <Text span size="xs" ff="monospace">
                  {describeGateway(gateway)}
                </Text>
              </Group>
            )
          })}
        </Stack>
      ),
    },
    { label: 'If none answers', render: ({ destination }) => fallback(destination) },
  ]
  const addButton = (
    <Button disabled={!loaded} onClick={() => setForm({})}>
      Add failover route
    </Button>
  )

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load failover routes.">
      <AreaAction>{addButton}</AreaAction>
      {kernel.isError && <LoadError>Failed to load which gateways are in use.</LoadError>}
      <DataTable
        rows={routes}
        rowKey={({ destination }) => destination}
        columns={columns}
        badges={(route) => (
          <>
            {isDefaultRoute(route.destination) && <Badge color="gray">Default route</Badge>}
            {live && route.queued !== 'deleted' && unrouted(route).length > 0 && (
              <Badge color="yellow">Check needs a route</Badge>
            )}
          </>
        )}
        actions={(route) => {
          const target = `failover route ${route.destination}${vrf && ` in VRF ${vrf}`}`
          return (
            <>
              {route.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ route })} />
              )}
              <DeleteAction
                row={route}
                path={failoverRoutePath(base, route.destination)}
                target={target}
                warning={isDefaultRoute(route.destination) ? deleteWarning(fallback(route.destination)) : undefined}
              />
            </>
          )
        }}
        empty="No failover routes yet."
        emptyAction={addButton}
      />
      {form && (
        <FailoverRouteForm
          base={base}
          vrf={vrf}
          route={form.route}
          suggested={routes.some(({ destination }) => isDefaultRoute(destination)) ? '' : DEFAULT_ROUTES.ipv4}
          routes={routes}
          fallback={fallback}
          unrouted={unrouted}
          onClose={() => setForm(undefined)}
        />
      )}
    </LoadState>
  )
}

const deleteWarning = (fallback: string) =>
  `This is the default route. ${fallback ? `Without it, the router uses ${fallback}. ` : ''}It can lose its internet access, and you can lose access to this app.`

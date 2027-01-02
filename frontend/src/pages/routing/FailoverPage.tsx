import { Badge, Button, Group, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { AreaAction, AreaHelp } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import FailoverRouteForm from '../../components/routing/FailoverRouteForm'
import VrfScope from '../../components/VrfScope'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useKernelRoutes } from '../../hooks/useKernelRoutes'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ACCESS_UNKNOWN, accessDeleteWarning, carriesClient, clientRouteAfter, mayCarryClient } from '../../lib/accessRoutes'
import { asString, child } from '../../lib/configTree'
import {
  checkRoutes,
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
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import {
  DEFAULT_ROUTES,
  hasActiveDiscard,
  hasActivePath,
  isDefaultRoute,
  parseStaticRoutes,
  staticRoutePath,
} from '../../lib/staticRouteForm'

export default function FailoverPage() {
  return (
    <>
      <AreaHelp text="Sends everything over the first gateway whose check succeeds. Each line to the internet also needs its own source NAT rule." />
      <VrfScope>{(base, vrf) => <FailoverRoutes base={base} vrf={vrf} />}</VrfScope>
    </>
  )
}

function FailoverRoutes({ base, vrf }: { base: string[]; vrf: string }) {
  const { rows, data, loaded, isError } = useQueuedConfig(base.join(' '))
  const interfaces = useQueuedConfig('interfaces')
  const { data: live, isError: isLiveError } = useInterfaces()
  const access = useAccessAddresses()
  const [form, setForm] = useState<{ route?: FailoverRoute }>()

  const routes = rows(parseFailoverRoutes, ({ destination }) => failoverRoutePath(base, destination))
  const allStaticRoutes = rows(
    (protocols) => parseStaticRoutes(protocols, 'ipv4'),
    ({ destination }) => staticRoutePath(base, 'ipv4', destination),
  )
  const staticRoutes = keptEntries(allStaticRoutes)
  const networks = Object.fromEntries(
    (live ?? []).map(({ name, addresses }) => [
      name,
      addresses.map(({ address, prefixLen }) => `${address}/${prefixLen}`),
    ]),
  )
  // Without the networks, each neighbor would seem to need a route.
  const unrouted = (route: FailoverRoute) =>
    live ? unroutedTargets({ ...route, base, staticRoutes, networks }) : []
  const clientRoute = clientRouteAfter(access, [
    ...routes,
    ...allStaticRoutes.filter((route) => route.queued === 'deleted' || hasActivePath(route)),
  ])
  const isClientRoute = (destination: string) => !vrf && carriesClient(destination, { ...access, clientRoute })
  const accessUnknown = (destination: string) => mayCarryClient(destination, access, !!vrf)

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
    const own = staticRoutes.find((route) => route.destination === destination)
    if (own && hasActivePath(own)) return 'the static route'
    if (own && hasActiveDiscard(own)) return 'the static route, which drops the traffic'
    if (!isDefaultRoute(destination)) return 'a route to a larger network, if there is one'
    if (defaultRoutes.length > 0) return `the default route of ${defaultRoutes.join(', ')}`
    return interfaces.loaded ? 'no default route, unless a routing protocol has one' : ''
  }

  function deleteWarning(route: Queued<FailoverRoute>) {
    const { destination } = route
    const isOnRouter = route.queued !== 'new'
    const next = fallback(destination)
    const leadsToClient = destination === clientRoute && isClientRoute(destination)
    const leftover = checkRoutes(route, keptEntries(routes), staticRoutes)
    return [
      isOnRouter &&
        isDefaultRoute(destination) &&
        `This is the default route. ${next ? `Without it, the router uses ${next}. ` : ''}It can lose its internet access, and you can lose access to this app.`,
      isOnRouter && leadsToClient && accessDeleteWarning(access),
      isOnRouter && !leadsToClient && accessUnknown(destination) && ACCESS_UNKNOWN,
      leftover.length > 0 &&
        `These static routes for its checks stay: ${leftover.join(', ')}. If nothing else needs them, delete them under Static Routes.`,
    ]
      .filter(Boolean)
      .join(' ')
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
      {isLiveError && !live && (
        <LoadError>Failed to load the networks of the interfaces. This page can&apos;t tell which checks need a route.</LoadError>
      )}
      {kernel.isError && <LoadError>Failed to load which gateways are in use.</LoadError>}
      <DataTable
        rows={routes}
        rowKey={({ destination }) => destination}
        columns={columns}
        badges={(route) => (
          <>
            {isDefaultRoute(route.destination) && <Badge color="gray">Default route</Badge>}
            {route.queued !== 'deleted' && unrouted(route).length > 0 && (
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
                warning={deleteWarning(route)}
                warnNew
                disabled={access.isLoading}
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
          clientOf={(destination) => (access.clientInterface && isClientRoute(destination) ? access.client : '')}
          accessUnknown={(destination) => isClientRoute(destination) || accessUnknown(destination)}
          onClose={() => setForm(undefined)}
        />
      )}
    </LoadState>
  )
}

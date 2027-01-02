import { Badge, Button, Group, NativeSelect, Stack } from '@mantine/core'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import InfoTooltip from '../../components/InfoTooltip'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import PolicyNameField from '../../components/PolicyNameField'
import QueuedBadge from '../../components/QueuedBadge'
import RowAction from '../../components/RowAction'
import StaticRouteForm from '../../components/routing/StaticRouteForm'
import VrfScope from '../../components/VrfScope'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRoutingTables } from '../../hooks/useRoutingTables'
import { ACCESS_UNKNOWN, accessDeleteWarning, carriesClient, clientRouteAfter, mayCarryClient } from '../../lib/accessRoutes'
import { failoverRoutePath, parseFailoverRoutes } from '../../lib/failoverRouteForm'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import { usersOfTable } from '../../lib/policyRoutes'
import { keptEntries } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { tableLabel, tableToOps, type RoutingTable } from '../../lib/routingTables'
import { compareNames } from '../../lib/sortable'
import {
  DEFAULT_ROUTES,
  describePaths,
  hasActivePath,
  isDefaultRoute,
  parseStaticRoutes,
  parseStaticSettings,
  staticRoutePath,
  staticSettingsToOps,
  tablePath,
  type RouteFamily,
  type StaticRoute,
} from '../../lib/staticRouteForm'
import { VRF_ROUTING_STAYS } from '../../lib/vrfForm'
import { queueChanges } from '../../store/pendingChanges'
import { forgetUnqueuedInput } from '../../store/unqueuedInput'

const FAMILIES = [
  { family: 'ipv4', label: 'IPv4' },
  { family: 'ipv6', label: 'IPv6' },
] as const

const columns: Column<StaticRoute>[] = [
  {
    label: 'Destination',
    render: (route) => route.destination,
    compare: (a, b) => compareNames(a.destination, b.destination),
    mono: true,
  },
  {
    label: 'Paths',
    render: (route) =>
      describePaths(route).map((path) => (
        <span key={path} className="block">
          {path}
        </span>
      )),
    mono: true,
  },
  { label: 'Description', render: (route) => route.description },
]

export default function StaticRoutesPage() {
  const { table } = useParams()
  return (
    <VrfScope>
      {(base, vrf) => <StaticRoutes base={base} vrf={vrf} table={vrf ? undefined : table} />}
    </VrfScope>
  )
}

interface StaticRoutesProps {
  base: string[]
  vrf: string
  table?: string
}

function StaticRoutes({ base, vrf, table }: StaticRoutesProps) {
  const { rows, loaded, isError } = useQueuedConfig(base.join(' '))
  const { tables, vrfOf } = useRoutingTables()
  const access = useAccessAddresses()
  const isDeleted = tables.some(({ number, queued }) => number === table && queued === 'deleted')
  const place = vrf ? ` in VRF ${vrf}` : table ? ` in table ${table}` : ''
  const failoverRoutes = rows(parseFailoverRoutes, ({ destination }) => failoverRoutePath(base, destination))
  const failover = keptEntries(failoverRoutes).map(({ destination }) => destination)

  const routesOf = (family: RouteFamily) =>
    rows(
      (protocols) => parseStaticRoutes(protocols, family, table),
      ({ destination }) => staticRoutePath(base, family, destination, table),
    )
  const routes = FAMILIES.flatMap(({ family }) => routesOf(family))
  const isOnly = keptEntries(routes).length === 1
  const clientRoute = clientRouteAfter(access, [
    ...failoverRoutes,
    ...routes.filter((route) => route.queued === 'deleted' || hasActivePath(route)),
  ])

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load static routes.">
      {/* A VRF has a single table. */}
      {!vrf && <TableChoice table={table} tables={tables} vrfOf={vrfOf} />}
      {/* Another table is another page: an open form must not carry over. */}
      {FAMILIES.map(({ family }) => (
        <RouteSection
          key={`${table} ${family}`}
          base={base}
          family={family}
          place={place}
          table={table}
          routes={routesOf(family)}
          emptyNode={vrf && isOnly ? [...base, 'static'] : undefined}
          failover={table ? [] : failover}
          isDeleted={isDeleted}
          hasDeleted={routes.some(({ queued }) => queued === 'deleted')}
          clientRoute={clientRoute}
          accessUnknown={(destination) => mayCarryClient(destination, access, !!vrf || !!table)}
          access={access}
          isClientRoute={(destination) => !vrf && !table && carriesClient(destination, { ...access, clientRoute })}
        />
      ))}
      {!table && !vrf && <RouteMapSection />}
    </LoadState>
  )
}

/** What the main table passes on to the kernel, for all static routes. */
function RouteMapSection() {
  const { node } = useQueuedConfig('protocols')
  const { committed, ...saved } = node(parseStaticSettings, ['protocols', 'static'])

  return (
    <Section title="Settings">
      <SettingsForm target="static routes" saved={saved} committed={committed} toOps={staticSettingsToOps}>
        {({ values, update }) => (
          <PolicyNameField
            label="Route map"
            node="route-map"
            value={values.routeMap}
            onChange={(value) => update('routeMap', value)}
            hint="Decides which static routes the router really uses, and can change them, for example their source address. A route map that denies the default route cuts the internet access."
          />
        )}
      </SettingsForm>
    </Section>
  )
}

interface TableChoiceProps {
  /** undefined = the main one. */
  table?: string
  tables: Queued<RoutingTable>[]
  vrfOf: (table: string) => string | undefined
}

/** Chooses which routing table the page shows, and adds, edits and deletes
 * the tables besides the main one. */
function TableChoice({ table, tables, vrfOf }: TableChoiceProps) {
  const navigate = useNavigate()
  const policyConfig = useQueuedConfig('policy')
  const policy = policyConfig.node((policy) => ({ policy }), ['policy']).policy
  const [form, setForm] = useState<{ table?: RoutingTable }>()

  const row = tables.find(({ number }) => number === table)
  const users = table ? usersOfTable(policy, table) : []
  // A new try after a failure is no loading: the question would close.
  const isFailed = !policyConfig.loaded && (policyConfig.isError || policyConfig.errorUpdateCount > 0)
  const isLoading = !policyConfig.loaded && !isFailed
  const open = (number: string) =>
    void navigate(number ? `/protocols/static/${encodeURIComponent(number)}` : '/protocols/static')

  return (
    <Stack gap="xs" mb="md">
      <Group gap="xs" align="flex-end">
        <NativeSelect
          label="Routing table"
          value={table ?? ''}
          onChange={(e) => open(e.target.value)}
          data={[
            { value: '', label: 'main: the normal routes' },
            ...tables.map(({ number }) => ({ value: number, label: tableLabel(number, tables) })),
            ...(table && !row ? [table] : []),
          ]}
        />
        {row && (
          <Group gap={2} h={30}>
            {row.queued && <QueuedBadge kind={row.queued} />}
            {row.queued !== 'deleted' && (
              <RowAction kind="edit" target={`table ${row.number}`} onClick={() => setForm({ table: row })} />
            )}
            <DeleteAction
              row={row}
              path={tablePath(row.number)}
              target={`table ${row.number}`}
              disabled={isLoading}
              warning={`All its routes are deleted too.${
                users.length > 0
                  ? ` These send traffic to it, which then takes the normal route: ${users.join(', ')}.`
                  : isFailed
                    ? ' It is not known which rules under Policy send traffic to it, because they could not be loaded.'
                    : ''
              }`}
            />
          </Group>
        )}
        <Button variant="default" onClick={() => setForm({})}>
          Add table
        </Button>
        {table && (
          <Group gap={6} h={30}>
            {policyConfig.loaded && users.length === 0 && <Badge color="gray">Not used</Badge>}
            <InfoTooltip
              text={
                users.length > 0
                  ? `Only for the traffic that these send here: ${users.join(', ')}.`
                  : 'Rules under Policy, Policy Routes and Local Route can send traffic here.'
              }
            />
          </Group>
        )}
      </Group>
      {table && isFailed && (
        <LoadError>Failed to load which rules under Policy send traffic to this table.</LoadError>
      )}
      {form && (
        <TableForm
          table={form.table}
          tables={tables}
          vrfOf={vrfOf}
          onQueued={open}
          onClose={() => setForm(undefined)}
        />
      )}
    </Stack>
  )
}

interface TableFormProps extends Omit<TableChoiceProps, 'table'> {
  /** undefined = adding a new table. */
  table?: RoutingTable
  onQueued: (number: string) => void
  onClose: () => void
}

function TableForm({ table, tables, vrfOf, onQueued, onClose }: TableFormProps) {
  const [numberInput, setNumber] = useState(table?.number ?? '')
  const [description, setDescription] = useState(table?.description ?? '')
  const number = numberInput.trim()

  function newNumberError(submitted: boolean) {
    if (!number) return submitted && 'Enter a number.'
    const existing = tables.find((other) => other.number === number)
    if (existing?.queued === 'deleted') return `Commit the deletion of table ${number} before you add it again.`
    if (existing) return `Table ${number} already exists. Enter another one.`
    const vrf = vrfOf(number)
    return numberError(number, 1, 200) ?? (vrf && `This is the table of the VRF ${vrf}.`)
  }

  return (
    <FormDrawer
      title={table ? `Edit table ${number}` : 'Add table'}
      dirty={number !== (table?.number ?? '') || description.trim() !== (table?.description ?? '')}
      onSubmit={() => {
        queueChanges(tableToOps(number, table?.description, description), {
          kind: table ? 'changed' : 'new',
          text: `table ${number}`,
        })
        // It is queued now, so opening the table must not ask about it.
        forgetUnqueuedInput()
        onQueued(number)
      }}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Number"
            required={!table}
            data-autofocus={table ? undefined : true}
            locked={!!table}
            inputMode="numeric"
            placeholder="100"
            value={numberInput}
            onChange={setNumber}
            error={!table && newNumberError(submitted)}
          />
          <TextField
            label="Description"
            data-autofocus={table ? true : undefined}
            placeholder="VPN"
            value={description}
            onChange={setDescription}
            error={descriptionError(description)}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

interface RouteSectionProps {
  base: string[]
  family: RouteFamily
  /** Such as " in table 100", empty for the normal routes. */
  place: string
  table?: string
  routes: Queued<StaticRoute>[]
  /** The destinations that have a failover route too. */
  failover: string[]
  /** What to delete with the last route. VyOS 2025.11 can't delete a VRF with
   * the empty node as long as there are other VRFs. */
  emptyNode?: string[]
  /** Whether the whole table is queued for deletion. */
  isDeleted: boolean
  /** Whether a route of either family is. */
  hasDeleted: boolean
  /** The route that leads to the user's device. */
  clientRoute: string
  /** Whether the route leads there, or would do so. */
  isClientRoute: (destination: string) => boolean
  /** Whether it isn't known which route leads to the user's device. */
  accessUnknown: (destination: string) => boolean
  access: ReturnType<typeof useAccessAddresses>
}

/** What stops working without a route. */
function deleteWarning(destination: string, place: string, accessWarning: string | undefined, table?: string) {
  if (!isDefaultRoute(destination)) {
    return accessWarning
  }
  return table
    ? `This is the default route of table ${table}. Without it, the traffic that is sent to this table takes the normal route.`
    : `This is the default route${place}. Without it, the router can lose its internet access${place}, and you can lose access to this app.`
}

function RouteSection({
  base,
  family,
  place,
  table,
  routes,
  failover,
  emptyNode,
  isDeleted,
  hasDeleted,
  clientRoute,
  isClientRoute,
  accessUnknown,
  access,
}: RouteSectionProps) {
  const { label } = FAMILIES.find((f) => f.family === family)!
  const [form, setForm] = useState<{ route?: StaticRoute }>()

  const addButton = (
    <Button disabled={isDeleted} onClick={() => setForm({})}>
      Add {label} route
    </Button>
  )

  return (
    <Section
      title={`${label} routes`}
      action={addButton}
    >
      <DataTable
        rows={routes}
        rowKey={(route) => route.destination}
        columns={columns}
        badges={(route) => (
          <>
            {isDefaultRoute(route.destination) && <Badge color="gray">Default route</Badge>}
            {failover.includes(route.destination) && <Badge color="yellow">After failover</Badge>}
          </>
        )}
        actions={(route) => {
          const target = `static route ${route.destination}${place}`
          return (
            <>
              {route.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ route })} />
              )}
              {!isDeleted && (
                <DeleteAction
                  row={route}
                  path={staticRoutePath(base, family, route.destination, table)}
                  // Without a deleted route, a new one is all there is.
                  emptyParent={route.queued !== 'new' || hasDeleted ? emptyNode : undefined}
                  target={target}
                  disabled={access.isLoading}
                  warning={[
                    deleteWarning(
                      route.destination,
                      place,
                      route.destination === clientRoute && isClientRoute(route.destination)
                        ? accessDeleteWarning(access)
                        : accessUnknown(route.destination)
                          ? ACCESS_UNKNOWN
                          : undefined,
                      table,
                    ),
                    emptyNode && VRF_ROUTING_STAYS,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                />
              )}
            </>
          )
        }}
        empty={`No ${label} static routes yet.`}
        emptyAction={addButton}
      />
      {form && (
        <StaticRouteForm
          base={base}
          family={family}
          place={place}
          table={table}
          route={form.route}
          suggested={table && !routes.some((route) => isDefaultRoute(route.destination)) ? DEFAULT_ROUTES[family] : ''}
          routes={routes}
          failover={failover}
          clientOf={(destination) => (access.clientInterface && isClientRoute(destination) ? access.client : '')}
          accessUnknown={(destination) => isClientRoute(destination) || accessUnknown(destination)}
          onClose={() => setForm(undefined)}
        />
      )}
    </Section>
  )
}

import { Alert, Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { ipAddressError, newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import {
  blankDiscard,
  blankRoutePath,
  blankStaticRoute,
  DEFAULT_ROUTES,
  DISCARD_KINDS,
  isDefaultRoute,
  staticRouteToOps,
  type Discard,
  type DiscardKind,
  type RouteFamily,
  type RoutePath,
  type StaticRoute,
  type StaticRouteValues,
} from '../../lib/staticRouteForm'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import SelectField from '../SelectField'
import TextField from '../TextField'

const FAMILIES = [
  { family: 'ipv4', label: 'IPv4', prefix: '198.51.100.0/24', nextHop: '192.0.2.1' },
  { family: 'ipv6', label: 'IPv6', prefix: '2001:db8:1::/48', nextHop: '2001:db8::1' },
] as const

interface StaticRouteFormProps {
  family: RouteFamily
  /** The routing table, if not the main one. */
  table?: string
  /** undefined = adding a new route. */
  route?: StaticRoute
  /** Suggests a destination for a new route. */
  suggested?: string
  /** All routes of the family in the table. */
  routes: Queued<StaticRoute>[]
  onClose: () => void
}

/** The drawer to add or edit a static route. */
export default function StaticRouteForm({
  family,
  table,
  route,
  suggested = '',
  routes,
  onClose,
}: StaticRouteFormProps) {
  const { label, prefix, nextHop } = FAMILIES.find((f) => f.family === family)!
  const ipv6 = family === 'ipv6'
  const [destinationInput, setDestination] = useState(route?.destination ?? suggested)
  const [values, setValues] = useState<StaticRouteValues>(route ?? blankStaticRoute())
  const interfaceNames = useInterfaceNames()

  const destination = destinationInput.trim()
  const name = `static route ${destination}${table ? ` in table ${table}` : ''}`
  const ops = staticRouteToOps(family, destination, route, values, table)
  const hasPath =
    values.nextHops.length + values.interfaces.length + values.dhcpInterfaces.length > 0 ||
    DISCARD_KINDS.some((kind) => values[kind].active)

  // VyOS accepts only one of them, unless the other is disabled.
  const discardKind = DISCARD_KINDS.filter((kind) => values[kind].active).sort(
    (a, b) => Number(isDisabled(a)) - Number(isDisabled(b)),
  )[0]
  const discard = discardKind ? values[discardKind] : blankDiscard()

  function isDisabled(kind: DiscardKind) {
    return route?.disabledDiscards.includes(kind) ?? false
  }

  function updateDiscard(changed: Partial<Discard>) {
    update({ [discardKind]: { ...discard, ...changed } })
  }

  function update(changed: Partial<StaticRouteValues>) {
    setValues((v) => ({ ...v, ...changed }))
  }

  function destinationError(submitted: boolean) {
    if (route) return
    if (!destination) return submitted && 'Enter a destination.'
    return (
      prefixError(destination, ipv6) ??
      newNameError(
        destination,
        routes.map((other) => ({ name: other.destination, queued: other.queued })),
      )
    )
  }

  function viaError(paths: RoutePath[], index: number, submitted: boolean) {
    const via = paths[index].via.trim()
    if (!via) return submitted && 'Fill this in, or remove the entry.'
    if (paths.findIndex((path) => path.via.trim() === via) !== index) return `${via} is already in the list.`
  }

  const distanceField = (distance: string, onChange: (distance: string) => void) => (
    <TextField
      label="Distance"
      inputMode="numeric"
      placeholder="1"
      value={distance}
      onChange={onChange}
      error={numberError(distance, 1, 255)}
      hint="The router uses the path with the lowest distance. The others are only used when it fails."
    />
  )

  const pathFields = (path: RoutePath, updatePath: (path: Partial<RoutePath>) => void) => (
    <>
      {distanceField(path.distance, (distance) => updatePath({ distance }))}
      <CheckField label="Disabled" value={path.disabled} onChange={(disabled) => updatePath({ disabled })} />
    </>
  )

  return (
    <FormDrawer
      title={route ? `Edit ${name}` : `Add ${label} route${table ? ` to table ${table}` : ''}`}
      dirty={ops.length > 0 || (!route && destination !== suggested)}
      onSubmit={() => queueChanges(ops, { kind: route ? 'changed' : 'new', text: name })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {!table && isDefaultRoute(destination) && (
            <Alert color="yellow" py="xs">
              This is the default route. If its path doesn't work, the router can lose its internet access, and you can
              lose access to this app. Use Safe apply for such a change.
            </Alert>
          )}
          <TextField
            label="Destination"
            required={!route}
            data-autofocus={route ? undefined : true}
            disabled={!!route}
            placeholder={prefix}
            value={destinationInput}
            onChange={setDestination}
            error={destinationError(submitted)}
            hint={route ? undefined : `The network to reach, or ${DEFAULT_ROUTES[family]} for ${table ? 'all traffic' : 'the default route'}.`}
          />

          <EntriesField
            legend="Next hops"
            entryName="next hop"
            entries={values.nextHops}
            onChange={(nextHops) => update({ nextHops })}
            blank={blankRoutePath}
            error={submitted && !hasPath && 'Add at least one path, here or below.'}
          >
            {(path, updatePath, isNew) => (
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Address"
                  disabled={!isNew}
                  placeholder={nextHop}
                  value={path.via}
                  onChange={(via) => updatePath({ via })}
                  error={viaError(values.nextHops, values.nextHops.indexOf(path), submitted) || ipAddressError(path.via, label)}
                />
                {pathFields(path, updatePath)}
              </SimpleGrid>
            )}
          </EntriesField>

          <EntriesField
            legend="Interfaces without a next hop"
            entryName="interface"
            entries={values.interfaces}
            onChange={(interfaces) => update({ interfaces })}
            blank={blankRoutePath}
          >
            {(path, updatePath, isNew) => (
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <InterfaceField
                  label="Interface"
                  disabled={!isNew}
                  placeholder="wg0"
                  value={path.via}
                  onChange={(via) => updatePath({ via })}
                  error={viaError(values.interfaces, values.interfaces.indexOf(path), submitted)}
                />
                {pathFields(path, updatePath)}
              </SimpleGrid>
            )}
          </EntriesField>

          {!ipv6 && (
            <ListField
              label="Gateway from DHCP on"
              placeholder="eth0"
              suggestions={interfaceNames}
              value={values.dhcpInterfaces}
              onChange={(dhcpInterfaces) => update({ dhcpInterfaces })}
              hint="Interfaces that get their address by DHCP. The route uses the gateway that they get with it."
            />
          )}

          <Fieldset legend="Drop the traffic">
            <Stack gap="xs">
              {table && (
                <Text size="xs" c="dimmed">
                  If no path of this route works, the traffic takes the normal route. To drop it then instead, choose
                  blackhole with the distance 254.
                </Text>
              )}
              <SelectField
                label="Drop"
                options={DISCARD_KINDS}
                empty="No"
                value={discardKind ?? ''}
                onChange={(kind) =>
                  update({
                    ...(discardKind && { [discardKind]: blankDiscard() }),
                    ...(kind && { [kind]: { ...discard, active: true } }),
                  })
                }
                hint="Blackhole drops the traffic silently. Reject also tells the sender that the destination can't be reached."
              />
              {discardKind && (
                <SimpleGrid cols={2} spacing="xs">
                  {distanceField(discard.distance, (distance) => updateDiscard({ distance }))}
                  <TextField
                    label="Tag"
                    inputMode="numeric"
                    placeholder="none"
                    value={discard.tag}
                    onChange={(tag) => updateDiscard({ tag })}
                    error={numberError(discard.tag, 1, 4294967295)}
                    hint="A number that route maps can match."
                  />
                </SimpleGrid>
              )}
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

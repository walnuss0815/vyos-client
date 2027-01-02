import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { useVrfChoices } from '../../hooks/useVrfNames'
import { ACCESS_UNKNOWN } from '../../lib/accessRoutes'
import { descriptionError, ipAddressError, newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import { missingError } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import {
  blankDiscard,
  blankRoutePath,
  blankStaticRoute,
  DEFAULT_ROUTES,
  DISCARD_KINDS,
  isDefaultRoute,
  staticRoutePath,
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
import BfdProfileField from './BfdProfileField'
import EntriesField from '../EntriesField'
import Fieldset from '../Fieldset'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const FAMILIES = [
  { family: 'ipv4', label: 'IPv4', prefix: '198.51.100.0/24', nextHop: '192.0.2.1' },
  { family: 'ipv6', label: 'IPv6', prefix: '2001:db8:1::/48', nextHop: '2001:db8::1' },
] as const

interface StaticRouteFormProps {
  /** Where the routes are, see VrfScope. */
  base: string[]
  family: RouteFamily
  /** Where the route is, such as " in table 100". Empty for the normal ones. */
  place: string
  /** The routing table, if not the main one. */
  table?: string
  /** undefined = adding a new route. */
  route?: StaticRoute
  /** Suggests a destination for a new route. */
  suggested?: string
  /** All routes of the family in the table. */
  routes: Queued<StaticRoute>[]
  /** The destinations that have a failover route too. */
  failover: string[]
  /** The address of the user's device, if a route to `destination` leads there. */
  clientOf?: (destination: string) => string
  /** Whether it isn't known which route leads to the user's device. */
  accessUnknown?: (destination: string) => boolean
  onClose: () => void
}

/** The drawer to add or edit a static route. */
export default function StaticRouteForm({
  base,
  family,
  place,
  table,
  route,
  suggested = '',
  routes,
  failover,
  clientOf,
  accessUnknown,
  onClose,
}: StaticRouteFormProps) {
  const { label, prefix, nextHop } = FAMILIES.find((f) => f.family === family)!
  const ipv6 = family === 'ipv6'
  const [destinationInput, setDestination] = useState(route?.destination ?? suggested)
  const [values, setValues] = useState<StaticRouteValues>(route ?? blankStaticRoute())
  const interfaceNames = useInterfaceNames()
  const vrfs = useVrfChoices()

  const destination = destinationInput.trim()
  const client = clientOf?.(destination)
  const name = `static route ${destination}${place}`
  const ops = staticRouteToOps(base, family, destination, route, values, table)
  const { has } = useRouterOptions()
  const hasOption = (...path: string[]) => has([...staticRoutePath(base, family, destination, table), ...path])
  const hasPath =
    values.nextHops.length + values.interfaces.length + values.dhcpInterfaces.length > 0 ||
    DISCARD_KINDS.some((kind) => values[kind].active)

  // VyOS accepts only one of them, unless the other is disabled.
  const discardKind = DISCARD_KINDS.filter((kind) => values[kind].active).sort(
    (a, b) => Number(isDisabled(a)) - Number(isDisabled(b)),
  )[0]
  const discard = discardKind ? values[discardKind] : blankDiscard()

  function isDisabled(kind: DiscardKind) {
    return route?.[kind].disabled ?? false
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

  const moreFields = (path: RoutePath, updatePath: (path: Partial<RoutePath>) => void, isNextHop: boolean) => (
    <OptionalFieldset legend="More options" empty={!path.vrf && !path.segments && !path.bfd}>
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SuggestField
            label="Through VRF"
            placeholder="the same"
            suggestions={vrfs ?? []}
            value={path.vrf}
            onChange={(vrf) => updatePath({ vrf })}
            error={missingError(path.vrf.trim(), vrfs, 'VRF')}
            hint={`The VRF that ${isNextHop ? 'the address is reachable in' : 'the interface belongs to'}, if it is not the one of this route. default is the router itself.`}
          />
          <TextField
            label="SRv6 segments"
            placeholder="none"
            value={path.segments}
            onChange={(segments) => updatePath({ segments })}
            hidden={!hasOption(isNextHop ? 'next-hop' : 'interface', path.via, 'segments')}
            error={
              path.segments.split('/').some((segment) => segment.trim() && ipAddressError(segment.trim(), 'IPv6')) &&
              'Enter IPv6 addresses with / between them.'
            }
            hint="For segment routing: IPv6 addresses that the packets visit first, such as 2001:db8::1/2001:db8::2."
          />
        </SimpleGrid>
        {isNextHop && (
          <CheckField
            label="Watch the next hop with BFD"
            value={path.bfd}
            onChange={(bfd) => updatePath({ bfd })}
            hint="Notices within a second when the next hop is gone, and stops using it. The next hop has to have BFD set up for this router too."
          />
        )}
        {path.bfd && (
          <>
            <BfdProfileField value={path.bfdProfile} onChange={(bfdProfile) => updatePath({ bfdProfile })} />
            <CheckField
              label="Other routers are in between"
              value={path.bfdMultiHop}
              onChange={(bfdMultiHop) => updatePath({ bfdMultiHop })}
              hint="For a next hop that is not in a network of this router (multi-hop)."
            />
            {path.bfdMultiHop && (
              <TextField
                label="BFD source address"
                placeholder="automatic"
                value={path.bfdSource}
                onChange={(bfdSource) => updatePath({ bfdSource })}
                error={ipAddressError(path.bfdSource, label)}
                hint="An address of this router that the next hop expects BFD from."
              />
            )}
          </>
        )}
      </Stack>
    </OptionalFieldset>
  )

  const pathFields = (path: RoutePath, updatePath: (path: Partial<RoutePath>) => void) => (
    <>
      {distanceField(path.distance, (distance) => updatePath({ distance }))}
      <CheckField label="Disabled" value={path.disabled} onChange={(disabled) => updatePath({ disabled })} />
    </>
  )

  return (
    <FormDrawer
      title={route ? `Edit ${name}` : `Add ${label} route${place}`}
      dirty={ops.length > 0 || (!route && destination !== suggested)}
      onSubmit={() => queueChanges(ops, { kind: route ? 'changed' : 'new', text: name })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {!table && isDefaultRoute(destination) && (
            <Alert color="red" py="xs">
              This is the default route. If its path doesn't work, the router can lose its internet access, and you can
              lose access to this app. Use Safe apply for such a change.
            </Alert>
          )}
          {client && (
            <Alert color="red" py="xs">
              This route leads to your own device ({client}). If its path doesn&apos;t work, you can lose access to this
              app. Use Safe apply for such a change.
            </Alert>
          )}
          {!client && accessUnknown?.(destination) && !table && (
            <Alert color="red" py="xs">
              {ACCESS_UNKNOWN} Use Safe apply for such a change.
            </Alert>
          )}
          {failover.includes(destination) && (
            <Alert color="yellow" py="xs">
              There is also a failover route to this destination. The router only uses this static route while none of its
              gateways answers.
            </Alert>
          )}
          <TextField
            label="Destination"
            required={!route}
            data-autofocus={route ? undefined : true}
            locked={!!route}
            placeholder={prefix}
            value={destinationInput}
            onChange={setDestination}
            error={destinationError(submitted)}
            hint={route ? undefined : `The network to reach, or ${DEFAULT_ROUTES[family]} for ${table ? 'all traffic' : 'the default route'}.`}
          />
          <TextField
            label="Description"
            value={values.description}
            onChange={(description) => update({ description })}
            error={descriptionError(values.description)}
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
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Address"
                    locked={!isNew}
                    placeholder={nextHop}
                    value={path.via}
                    onChange={(via) => updatePath({ via })}
                    error={
                      viaError(values.nextHops, values.nextHops.indexOf(path), submitted) ||
                      ipAddressError(path.via, label)
                    }
                  />
                  <InterfaceField
                    label="On interface"
                    placeholder="automatic"
                    value={path.interface}
                    onChange={(value) => updatePath({ interface: value })}
                    hint={`Only needed if the address is not in a network of the router${ipv6 ? ', like all addresses that start with fe80' : ''}.`}
                  />
                  {pathFields(path, updatePath)}
                </SimpleGrid>
                {moreFields(path, updatePath, true)}
              </Stack>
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
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <InterfaceField
                    label="Interface"
                    locked={!isNew}
                    placeholder="wg0"
                    value={path.via}
                    onChange={(via) => updatePath({ via })}
                    error={viaError(values.interfaces, values.interfaces.indexOf(path), submitted)}
                  />
                  {pathFields(path, updatePath)}
                </SimpleGrid>
                {moreFields(path, updatePath, false)}
              </Stack>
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

          <Fieldset
            legend="Drop the traffic"
            help={table ? 'If no path works, the traffic takes the normal route. To drop it instead, choose blackhole with the distance 254.' : undefined}
          >
            <Stack gap="xs">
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
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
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
                  <CheckField
                    label="Disabled"
                    value={discard.disabled}
                    onChange={(disabled) => updateDiscard({ disabled })}
                    hidden={!hasOption(discardKind, 'disable')}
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

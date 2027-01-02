import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useDhcpInterfaces } from '../../hooks/useDhcpInterfaces'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import {
  failoverRouteToOps,
  interfaceOf,
  newGateway,
  orderOf,
  STATIC_METRIC,
  withTargets,
  type FailoverGateway,
  type FailoverRoute,
  type FailoverTarget,
  type GatewaySource,
  type UnroutedTarget,
} from '../../lib/failoverRouteForm'
import { ACCESS_UNKNOWN } from '../../lib/accessRoutes'
import { ipAddressError, newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { DEFAULT_ROUTES, isDefaultRoute } from '../../lib/staticRouteForm'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import VrfField from '../VrfField'

interface FailoverRouteFormProps {
  base: string[]
  vrf: string
  /** undefined = adding a new route. */
  route?: FailoverRoute
  /** Suggests a destination for a new route. */
  suggested: string
  routes: Queued<FailoverRoute>[]
  /** What the router uses for a destination if no gateway answers. */
  fallback: (destination: string) => string
  unrouted: (route: FailoverRoute) => UnroutedTarget[]
  /** The address of the user's device, if a route to `destination` leads there. */
  clientOf: (destination: string) => string
  /** Whether it isn't known which route leads to the user's device. */
  accessUnknown?: (destination: string) => boolean
  onClose: () => void
}

/** The drawer to add or edit a failover route. */
export default function FailoverRouteForm({
  base,
  vrf,
  route,
  suggested,
  routes,
  fallback,
  unrouted,
  clientOf,
  accessUnknown,
  onClose,
}: FailoverRouteFormProps) {
  const [destinationInput, setDestination] = useState(route?.destination ?? suggested)
  const [gateways, setGateways] = useState(() => route?.gateways ?? twoGateways())
  const [addsRoutes, setAddsRoutes] = useState(!route)
  const dhcpInterfaces = useDhcpInterfaces()

  const destination = destinationInput.trim()
  const name = `failover route ${destination}${vrf && ` in VRF ${vrf}`}`
  const problems = unrouted({ destination, gateways })
  const missingRoutes = problems.flatMap(({ op }) => op ?? [])
  const targets = problems.filter(({ op }) => op).map(({ target }) => target)
  const added = addsRoutes ? missingRoutes : []
  const ops = [...failoverRouteToOps(base, destination, route?.gateways ?? [], gateways), ...added]
  const isDefault = isDefaultRoute(destination)
  const client = clientOf(destination)
  const ending = fallback(destination)

  function destinationError(submitted: boolean) {
    if (route) return
    if (!destination) return submitted && 'Enter a destination.'
    return (
      prefixError(destination, false) ??
      newNameError(
        destination,
        routes.map((other) => ({ name: other.destination, queued: other.queued })),
      )
    )
  }

  return (
    <FormDrawer
      title={route ? `Edit ${name}` : `Add failover route${vrf && ` in VRF ${vrf}`}`}
      dirty={
        route ? ops.length > 0 : destination !== suggested || gateways.length !== 2 || !gateways.every(isUntouched)
      }
      onSubmit={() =>
        queueChanges(ops, {
          kind: route ? 'changed' : 'new',
          text: added.length > 0 ? `${name}, static routes to ${targets.join(', ')}` : name,
        })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {(isDefault || client || accessUnknown?.(destination)) && (
            <Alert color="red" py="xs">
              {isDefault
                ? 'This is the default route. If its checks fail, the router can lose its internet access, and you can lose access to this app. '
                : client
                  ? `This route leads to your own device (${client}). If its checks fail, you can lose access to this app. `
                  : `${ACCESS_UNKNOWN} `}
              {route && 'After a change, VyOS removes the route until its checks have succeeded again. '}
              Use Safe apply for such a change.
            </Alert>
          )}
          <TextField
            label="Destination"
            required={!route}
            data-autofocus={route ? undefined : true}
            locked={!!route}
            placeholder="198.51.100.0/24"
            value={destinationInput}
            onChange={setDestination}
            error={destinationError(submitted)}
            hint={
              route
                ? undefined
                : `The network to reach, or ${DEFAULT_ROUTES.ipv4} for the internet. VyOS has failover routes only for IPv4.`
            }
          />

          <EntriesField
            legend="Gateways"
            entryName="gateway"
            entries={gateways}
            onChange={setGateways}
            blank={() => newGateway(gateways)}
            error={submitted && gateways.length === 0 && 'Add at least one gateway.'}
          >
            {(gateway, update, isNew) => (
              <GatewayFields
                gateway={gateway}
                update={update}
                // The gateways of a new route are there from the start.
                isNew={isNew || !route}
                submitted={submitted}
                gateways={gateways}
                dhcpInterfaces={dhcpInterfaces}
              />
            )}
          </EntriesField>

          {destination && ending && (
            <Text size="xs" c="dimmed">
              If no gateway answers, the router uses {ending}.
            </Text>
          )}

          {problems.length > 0 && (
            <Alert color="yellow" py="xs">
              <Stack gap="xs">
                {problems.map(({ gateway, target, problem }) => (
                  <span key={`${gateway} ${target}`}>
                    {problem ??
                      `The router has no static route to ${target} over ${gateway}, so the check can fail or use another line.`}
                  </span>
                ))}
                {missingRoutes.length > 0 && (
                  <CheckField
                    label={`Also add static routes to ${targets.join(', ')}`}
                    value={addsRoutes}
                    onChange={setAddsRoutes}
                    hint="These addresses are then only reached over their gateway, also by your devices. Choose some that nothing else uses."
                  />
                )}
              </Stack>
            </Alert>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}

function twoGateways() {
  const first = newGateway([])
  return [first, newGateway([first])]
}

const isUntouched = ({ via, interface: name, targets }: FailoverGateway) => !via && !name && targets.length === 0

interface GatewayFieldsProps {
  gateway: FailoverGateway
  update: (values: Partial<FailoverGateway>) => void
  isNew: boolean
  submitted: boolean
  gateways: FailoverGateway[]
  dhcpInterfaces?: string[]
}

function GatewayFields({ gateway, update, isNew, submitted, gateways, dhcpInterfaces }: GatewayFieldsProps) {
  const interfaceNames = useInterfaceNames()
  const { source, targets, type } = gateway
  const via = gateway.via.trim()
  const usesDhcp = source === 'dhcp-interface'
  const name = interfaceOf(gateway)
  const field = <K extends keyof FailoverGateway>(key: K) => ({
    value: gateway[key],
    onChange: (value: FailoverGateway[K]) => update({ [key]: value }),
  })
  const updateTarget = (address: string, options: Partial<FailoverTarget>) =>
    update({ targets: targets.map((target) => (target.address === address ? { ...target, ...options } : target)) })

  function viaError() {
    if (!via) return submitted && (usesDhcp ? 'Enter an interface.' : 'Enter an address.')
    const isTwice = gateways.filter((other) => other.source === source && other.via.trim() === via).length > 1
    if (isTwice) return `${via} is already in the list.`
    return usesDhcp ? undefined : ipAddressError(via, 'IPv4')
  }

  const pause = Number(gateway.timeout)
  const warnings = [
    gateways.some((other) => other !== gateway && orderOf(other) === orderOf(gateway)) &&
      'Another gateway has the same order. VyOS then only uses one of them, whichever answers first.',
    orderOf(gateway) === STATIC_METRIC &&
      `The order ${STATIC_METRIC} is that of static routes and DHCP. If there is such a route to the same destination, VyOS never uses this gateway.`,
    usesDhcp &&
      via &&
      dhcpInterfaces &&
      !dhcpInterfaces.includes(via) &&
      `${via} doesn't get its address with DHCP, so VyOS doesn't know a gateway there.`,
    !usesDhcp &&
      name.startsWith('pppoe') &&
      !gateway.onlink &&
      'With PPPoE, the address of the gateway changes. Enter any address, such as 192.0.2.1, and switch on “Address outside of the network” under “More options”.',
    pause > 50 &&
      'With a pause this long, this app gives up before the last failover route is deleted. With more than 90 seconds, the deleted route even stays in use until the router restarts.',
  ].filter((warning) => typeof warning === 'string')

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Gateway"
          options={['dhcp-interface']}
          labels={{ 'dhcp-interface': 'From DHCP' }}
          empty="Fixed address"
          locked={!isNew}
          value={usesDhcp ? source : ''}
          onChange={(value) => update({ source: (value || 'next-hop') as GatewaySource, via: '', interface: '' })}
        />
        <TextField
          label="Order"
          inputMode="numeric"
          placeholder="1"
          {...field('metric')}
          error={numberError(gateway.metric, 1, 255)}
          hint="The router uses the gateway with the lowest number whose check succeeds. VyOS calls it metric."
        />
        {usesDhcp ? (
          <SuggestField
            label="Interface with DHCP"
            required={isNew}
            locked={!isNew}
            placeholder="eth0"
            suggestions={dhcpInterfaces ?? interfaceNames}
            {...field('via')}
            error={viaError()}
          />
        ) : (
          <>
            <TextField
              label="Address"
              required={isNew}
              locked={!isNew}
              placeholder="192.0.2.1"
              {...field('via')}
              error={viaError()}
            />
            <InterfaceField
              label="On interface"
              required
              placeholder="eth0"
              {...field('interface')}
              error={submitted && !name && 'Enter an interface.'}
            />
          </>
        )}
      </SimpleGrid>
      <ListField
        label="Addresses to check"
        required
        placeholder="192.0.2.1"
        suggestions={!usesDhcp && via ? [via] : []}
        value={targets.map(({ address }) => address)}
        onChange={(addresses) => update({ targets: withTargets(targets, addresses) })}
        check={(address) => ipAddressError(address, 'IPv4')}
        error={submitted && targets.length === 0 && 'Enter an address.'}
        hint="The gateway is used while they answer. Choose a different address on the internet for each gateway, which also notices a failure behind it."
      />
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Check with"
          options={['icmp', 'tcp', 'arp']}
          labels={{ icmp: 'Ping (ICMP)', tcp: 'Connection (TCP)', arp: 'ARP' }}
          empty="Default (ping)"
          value={type}
          onChange={(type) => update({ type, port: type === 'tcp' ? gateway.port : '' })}
          hint="ARP only finds devices in the same network, also those that don't answer a ping."
        />
        {(type === 'tcp' || gateway.port) && (
          <TextField
            label="Port"
            required={type === 'tcp'}
            inputMode="numeric"
            placeholder="443"
            {...field('port')}
            error={
              (submitted && type === 'tcp' && !gateway.port.trim() && 'Enter a port.') ||
              numberError(gateway.port, 1, 65535)
            }
          />
        )}
      </SimpleGrid>
      <OptionalFieldset
        legend="More options"
        empty={
          !gateway.timeout &&
          !gateway.policy &&
          !gateway.onlink &&
          !(usesDhcp && gateway.interface) &&
          targets.every((target) => !target.interface && !target.vrf)
        }
      >
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Pause (seconds)"
              inputMode="numeric"
              placeholder="10"
              {...field('timeout')}
              error={numberError(gateway.timeout, 1, 255)}
              hint="How long VyOS waits after this check. All checks run one after the other, so with two gateways and the default, it takes up to about 25 seconds to notice a failure. Open connections then break."
            />
            <SelectField
              label="Succeeds if"
              options={['any-available', 'all-available']}
              labels={{ 'any-available': 'Any address answers', 'all-available': 'All addresses answer' }}
              empty="Default (any)"
              {...field('policy')}
            />
            {usesDhcp && (
              <InterfaceField
                label="Send over interface"
                placeholder={via || 'the same'}
                {...field('interface')}
                hint="Only if the gateway is behind another interface than the one with DHCP."
              />
            )}
          </SimpleGrid>
          <CheckField
            label="Address outside of the network"
            {...field('onlink')}
            hint="The gateway is directly behind the interface, although its address is not in a network of it. For PPPoE and some hosting providers."
          />
          {targets.map(({ address, ...target }) => (
            <SimpleGrid key={address} cols={{ base: 1, xs: 2 }} spacing="xs">
              <InterfaceField
                label={`Interface for ${address}`}
                placeholder={name || 'the same'}
                value={target.interface}
                onChange={(value) => updateTarget(address, { interface: value })}
                error={type === 'tcp' && target.interface.trim() && 'Not possible with TCP. Leave it empty.'}
              />
              <VrfField
                label={`VRF for ${address}`}
                placeholder="the same"
                value={target.vrf}
                onChange={(vrf) => updateTarget(address, { vrf })}
                error={type === 'arp' && target.vrf.trim() && 'Not possible with ARP. Leave it empty.'}
              />
            </SimpleGrid>
          ))}
        </Stack>
      </OptionalFieldset>
      {warnings.map((warning) => (
        <Alert key={warning} color="yellow" py="xs">
          {warning}
        </Alert>
      ))}
    </Stack>
  )
}

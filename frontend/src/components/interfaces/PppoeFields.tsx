import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import {
  DEFAULT_PPPOE_MTU,
  loginErrors,
  mruError,
  pppoePath,
  sourceError,
  sourceWarnings,
  type PppoeValues,
} from '../../lib/pppoeForm'
import CheckField from '../CheckField'
import InterfaceField from '../InterfaceField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import TextField from '../TextField'
import VrfField from '../VrfField'
import DhcpClientFields from './DhcpClientFields'
import type { TypeFieldsProps } from './InterfaceForm'
import InterfaceOptionFields from './InterfaceOptionFields'

type Props = TypeFieldsProps<PppoeValues>

const fieldOf =
  ({ values, update }: Props) =>
  <K extends keyof PppoeValues>(key: K) => ({
    value: values[key],
    onChange: (value: PppoeValues[K]) => update({ [key]: value } as Partial<PppoeValues>),
  })

/** What every PPPoE connection needs. */
export function PppoeFields(props: Props) {
  const { name, values, submitted } = props
  const { node } = useQueuedConfig('interfaces')
  const { tree } = node((tree) => ({ tree }), ['interfaces'])
  const field = fieldOf(props)
  const source = values.source.trim()
  const login = submitted ? loginErrors(values) : {}
  const warnings = source ? sourceWarnings(name, source, tree) : []

  return (
    <>
      <SimpleGrid cols={2} spacing="xs">
        <TextField
          label="User name"
          {...field('username')}
          error={
            /^\p{ASCII}{0,128}$/u.test(values.username) ? login.username : 'Use at most 128 characters without accents.'
          }
          hint="From your provider. Often has several parts, such as a customer number and an ending with @."
        />
        <SecretField
          label="Password"
          {...field('password')}
          isSet={values.isSet.password}
          path={pppoePath(name, 'authentication', 'password')}
          error={
            /^[ -~]{0,512}$/.test(values.password ?? '') ? login.password : 'Use at most 512 characters without accents.'
          }
        />
      </SimpleGrid>
      <InterfaceField
        label="Connect through"
        required
        placeholder="eth0"
        {...field('source')}
        error={source ? sourceError(source, tree) : submitted && 'Enter an interface.'}
        hint="The port or VLAN with the modem. It needs no address. Some providers use a certain VLAN: add it to the port first."
      />
      {warnings.length > 0 && (
        <Alert color="yellow" py="xs">
          {warnings.map((warning) => (
            <div key={warning}>{warning}</div>
          ))}
        </Alert>
      )}
    </>
  )
}

const UNUSED = 'VyOS stores this value, but the current versions do nothing with it.'

/** The less common options of a PPPoE connection. */
export function PppoeOptions(props: Props) {
  const { name, values, update, submitted } = props
  const { mtu, mru, noPeerDns, noDefaultRoute, routeDistance, onDemand, idleTimeout, holdoff, vrf, addresses } = values
  const { serviceName, concentrator, hostUniq, localAddress, remoteAddress } = values
  const field = fieldOf(props)

  return (
    <>
      <OptionalFieldset legend="Packet size (MTU)" empty={!mtu && !mru}>
        <SimpleGrid cols={2} spacing="xs">
          <TextField
            label="MTU"
            inputMode="numeric"
            placeholder={DEFAULT_PPPOE_MTU}
            {...field('mtu')}
            // VyOS needs 1280 for IPv6, which it can't switch off here.
            error={numberError(mtu, 1280, 1500)}
            hint="The largest packet that the router sends. More than 1492 only works if the provider supports it."
          />
          <TextField
            label="MRU"
            inputMode="numeric"
            placeholder={mtu.trim() || DEFAULT_PPPOE_MTU}
            {...field('mru')}
            error={numberError(mru, 128, 16384) ?? mruError(values)}
            hint="The largest packet that the router accepts."
          />
        </SimpleGrid>
      </OptionalFieldset>

      <OptionalFieldset legend="DNS and default route" empty={!noPeerDns && !noDefaultRoute && !routeDistance}>
        <Stack gap="xs">
          <CheckField label="Don't use the provider's DNS servers" {...field('noPeerDns')} />
          <CheckField
            label="No default route"
            {...field('noDefaultRoute')}
            hint="The router then doesn't use this connection for the internet by itself."
          />
          <TextField
            label="Distance of the default route"
            inputMode="numeric"
            placeholder="1"
            {...field('routeDistance')}
            error={numberError(routeDistance, 1, 255)}
            hint="With several default routes, the router uses the one with the lowest distance. Use a high one for a backup connection."
          />
        </Stack>
      </OptionalFieldset>

      <OptionalFieldset legend="Connecting" empty={!onDemand && !idleTimeout && !holdoff && !vrf}>
        <Stack gap="xs">
          <CheckField
            label="Connect only when needed"
            {...field('onDemand')}
            hint="Waits for the first packet to the internet."
          />
          <SimpleGrid cols={2} spacing="xs">
            <TextField
              label="Disconnect without traffic after (seconds)"
              inputMode="numeric"
              placeholder="never"
              {...field('idleTimeout')}
              error={numberError(idleTimeout, 0, 86400)}
              hint={UNUSED}
            />
            <TextField
              label="Wait before a new try (seconds)"
              inputMode="numeric"
              placeholder="30"
              {...field('holdoff')}
              error={numberError(holdoff, 0, 86400)}
              hint="After the provider has ended the connection."
            />
            <VrfField
              {...field('vrf')}
              error={onDemand && vrf.trim() && 'Not possible together with "Connect only when needed".'}
            />
          </SimpleGrid>
        </Stack>
      </OptionalFieldset>

      <OptionalFieldset legend="Choose the provider" empty={!serviceName && !concentrator && !hostUniq}>
        <SimpleGrid cols={2} spacing="xs">
          <TextField
            label="Service name"
            placeholder="any"
            {...field('serviceName')}
            error={/^[a-z\d]*$/i.test(serviceName.trim()) ? undefined : 'Use only letters and digits.'}
            hint="Only connects to a provider that offers this service. Leave it empty unless your provider gave you one."
          />
          <TextField
            label="Access concentrator"
            placeholder="any"
            {...field('concentrator')}
            error={/^[-\w]*$/.test(concentrator.trim()) ? undefined : 'Use only letters, digits, - and _.'}
            hint="Only connects to the device of the provider with this name."
          />
          <TextField
            label="Host uniq"
            placeholder="automatic"
            {...field('hostUniq')}
            error={/^([\da-f]{2}){0,18}$/i.test(hostUniq.trim()) ? undefined : 'Enter up to 18 bytes like 0a1b2c.'}
            hint="Some providers only answer to the one of their own router."
          />
        </SimpleGrid>
      </OptionalFieldset>

      <OptionalFieldset legend="Fixed addresses" empty={!localAddress && !remoteAddress}>
        <SimpleGrid cols={2} spacing="xs">
          <TextField
            label="Own address"
            placeholder="from the provider"
            {...field('localAddress')}
            error={ipAddressError(localAddress, 'IPv4')}
            hint={UNUSED}
          />
          <TextField
            label="Address of the provider"
            placeholder="from the provider"
            {...field('remoteAddress')}
            error={ipAddressError(remoteAddress, 'IPv4')}
            hint={UNUSED}
          />
        </SimpleGrid>
      </OptionalFieldset>

      <CheckField
        label="Get an IPv6 address with DHCPv6"
        value={addresses.includes('dhcpv6')}
        onChange={(on) => update({ addresses: on ? ['dhcpv6'] : [] })}
        hint="Only if your provider says so. Most use SLAAC, which is in the IPv6 options."
      />
      <DhcpClientFields values={values} update={update} submitted={submitted} isPppoe />
      <InterfaceOptionFields
        name={name}
        values={values}
        update={update}
        without={[
          'arpCacheTimeout',
          'directedBroadcast',
          'noArpFilter',
          'arpAccept',
          'arpAnnounce',
          'arpIgnore',
          'proxyArp',
          'proxyArpPvlan',
          'noLinkDetect',
          'eui64Prefixes',
          'noLinkLocal',
          'reachableTime',
          'acceptDad',
          'dadTransmits',
          'sourceValidationIpv6',
        ]}
      />
    </>
  )
}

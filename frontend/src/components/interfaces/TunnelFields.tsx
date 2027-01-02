import { Anchor, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { prefixError } from '../../lib/fieldChecks'
import { keptEntries } from '../../lib/formFields'
import { parseInterfaces } from '../../lib/interfaceParse'
import { sourceError } from '../../lib/pppoeForm'
import {
  missingFields,
  showsOption,
  TUNNEL_KINDS,
  tunnelErrors,
  tunnelFormat,
  tunnelPath,
  type TunnelValues,
} from '../../lib/tunnelForm'
import CheckField from '../CheckField'
import InterfaceField from '../InterfaceField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import type { TypeFieldsProps } from './InterfaceForm'
import InterfaceOptionFields from './InterfaceOptionFields'

type Props = TypeFieldsProps<TunnelValues>

const KIND_LABELS = Object.fromEntries(Object.entries(TUNNEL_KINDS).map(([kind, { label }]) => [kind, label]))

function useTunnelFields({ name, values, update, submitted, hasField }: Props) {
  const { rows } = useQueuedConfig('interfaces')
  const others = keptEntries(
    rows(
      (tree) => parseInterfaces(tree, 'tunnel', tunnelFormat.parse),
      (tunnel) => tunnelPath(tunnel.name),
    ),
  ).filter((tunnel) => tunnel.name !== name)
  const errors = tunnelErrors(values, others)
  const missing = submitted ? missingFields(values) : {}

  return <K extends keyof TunnelValues>(key: K) => ({
    value: values[key],
    onChange: (value: TunnelValues[K]) => update({ [key]: value } as Partial<TunnelValues>),
    error: errors[key as keyof typeof errors] ?? missing[key as keyof typeof missing],
    hidden: !hasField(values, key),
  })
}

/** The kind of a tunnel and its two ends. */
export function TunnelFields(props: Props) {
  const { name, values } = props
  const field = useTunnelFields(props)
  const { node } = useQueuedConfig('interfaces')
  const { tree } = node((tree) => ({ tree }), ['interfaces'])
  const ownAddresses = useOwnAddresses()
  const kind = TUNNEL_KINDS[values.kind]
  const sourceInterface = field('sourceInterface')
  const source = values.sourceInterface.trim()

  const addresses = ownAddresses.filter((address) => address.includes(':') === !!kind?.overIpv6)

  return (
    <>
      <div>
        <SelectField
          label="Kind"
          required
          options={Object.keys(TUNNEL_KINDS)}
          labels={KIND_LABELS}
          empty="Choose a kind"
          {...field('kind')}
          hint="Both sides need the same kind. What comes before “over” is what the tunnel carries."
        />
        {kind && (
          <Text size="xs" c="dimmed" mt={4}>
            {kind.use} The firewall has to let protocol {kind.protocol} in from the other side.
          </Text>
        )}
      </div>
      {values.kind === 'sit' && (
        <Text size="xs" c="dimmed">
          With a tunnel broker, the remote address is the IPv4 address of its server. Your IPv6 address in the tunnel
          goes under Addresses, such as 2001:db8::2/64. Then add the{' '}
          <Anchor component={Link} to="/protocols/static" inherit>
            static route
          </Anchor>{' '}
          ::/0 through {name || 'this interface'}.
        </Text>
      )}
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SuggestField
          label="Local address"
          placeholder={kind?.overIpv6 ? '2001:db8::1' : '192.0.2.1'}
          suggestions={addresses}
          {...field('source')}
          hint={`The address of this router that the tunnel starts at. ${
            kind?.overIpv6 ? '' : 'Behind another router, it is the private one. '
          }If it changes, enter ${kind?.overIpv6 ? '::' : '0.0.0.0'} for any.`}
        />
        <TextField
          label="Remote address"
          required={values.kind !== 'gre'}
          placeholder={values.kind === 'gre' ? 'any' : kind?.overIpv6 ? '2001:db8:1::1' : '198.51.100.1'}
          {...field('remote')}
          hint={`The address where this router reaches the other side, not the one in the tunnel.${
            values.kind === 'gre' ? ' Only GRE for several other sides (DMVPN) has none.' : ''
          }`}
        />
        {showsOption(values, 'sourceInterface') && (
          <InterfaceField
            label="Only through interface"
            placeholder="any"
            {...sourceInterface}
            error={sourceInterface.error ?? (source ? sourceError(source, tree) : undefined)}
            hint="The packets of the tunnel only use this interface. It can also take the place of the local address."
          />
        )}
        {showsOption(values, 'key') && (
          <SecretField
            label="Key"
            readable
            inputMode="numeric"
            placeholder="none"
            {...field('key')}
            isSet={values.isSet.key}
            path={tunnelPath(name, 'parameters', 'ip', 'key')}
            hint="A number that tells several tunnels between the same two ends apart. The same on both sides. It protects nothing."
          />
        )}
      </SimpleGrid>
    </>
  )
}

const UNUSED = 'VyOS stores this value, but the current versions do nothing with it.'

/** The less common options of a tunnel. */
export function TunnelOptions(props: Props) {
  const { name, values, update, hasField } = props
  const field = useTunnelFields(props)
  const shows = (option: Parameters<typeof showsOption>[1]) => showsOption(values, option)
  const { erspanVersion, erspanIndex, erspanHardwareId, erspanDirection, prefix6rd, relayPrefix6rd } = values
  const isErspanEmpty = !erspanVersion && !erspanIndex && !erspanHardwareId && !erspanDirection
  const hasOptions =
    [values.ttl, values.tos, values.hopLimit, values.trafficClass, values.flowLabel, values.encapLimit].some(Boolean) ||
    values.multicast ||
    values.noPmtuDiscovery ||
    values.ignoreDf

  return (
    <>
      <InterfaceOptionFields name={name} values={values} update={update} hasField={hasField} without={['interfaceId']} />
      <OptionalFieldset legend="Tunnel options" empty={!hasOptions}>
        <Stack gap="xs">
          <CheckField
            label="Allow multicast"
            {...field('multicast')}
            hint="Routing protocols such as OSPF need it to find the other side."
          />
          {shows('noPmtuDiscovery') && (
            <CheckField
              label="Don't look for the largest packet size"
              {...field('noPmtuDiscovery')}
              hint="Routers on the way can then split packets that are too large for them. Needs 0 as the time to live."
            />
          )}
          {shows('ignoreDf') && (
            <CheckField
              label="Also split packets that forbid it"
              {...field('ignoreDf')}
              hint="Ignores the DF mark of the packets in the tunnel."
            />
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            {shows('ttl') && (
              <TextField
                label="Time to live (TTL)"
                inputMode="numeric"
                placeholder="64"
                {...field('ttl')}
                hint="How many routers the packets of the tunnel can pass. 0 takes the value of the packet inside."
              />
            )}
            {shows('tos') && (
              <TextField
                label="Type of service"
                inputMode="numeric"
                placeholder="that of the packet inside"
                {...field('tos')}
                hint="For priorities on the way. VyOS reads the digits as a hexadecimal number: 20 means 0x20."
              />
            )}
            {shows('hopLimit') && (
              <TextField
                label="Hop limit"
                inputMode="numeric"
                placeholder="64"
                {...field('hopLimit')}
                hint="How many routers the packets of the tunnel can pass. 0 takes the value of the packet inside."
              />
            )}
            {shows('trafficClass') && (
              <TextField
                label="Traffic class"
                placeholder="that of the packet inside"
                {...field('trafficClass')}
                hint="For priorities on the way, as a hexadecimal number like 0x1c."
              />
            )}
            {shows('flowLabel') && (
              <SuggestField
                label="Flow label"
                placeholder="0x0"
                suggestions={['inherit']}
                {...field('flowLabel')}
                hint="Routers can use it to keep packets on the same way. inherit takes that of the packet inside."
              />
            )}
            {shows('encapLimit') && (
              <SuggestField
                label="Tunnels in this tunnel"
                placeholder="4"
                suggestions={['none']}
                {...field('encapLimit')}
                hint="How many more tunnels its packets can go through (encapsulation limit). none leaves the limit out. Some providers need that."
              />
            )}
          </SimpleGrid>
        </Stack>
      </OptionalFieldset>
      {shows('erspanVersion') && (
        <OptionalFieldset legend="ERSPAN" empty={isErspanEmpty}>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Version"
              options={['1', '2']}
              labels={{ '1': '1 (type II)', '2': '2 (type III)' }}
              empty="Default (1)"
              {...field('erspanVersion')}
            />
            <TextField
              label="Index"
              inputMode="numeric"
              placeholder="0"
              {...field('erspanIndex')}
              hint="Tells the other side where the copy comes from. Only version 1 uses it."
            />
            <SelectField
              label="Direction"
              options={['ingress', 'egress']}
              labels={{ ingress: 'Incoming traffic', egress: 'Outgoing traffic' }}
              empty="Not set"
              {...field('erspanDirection')}
              hint="What the copies are marked as. Only for version 2, which needs it."
            />
            <TextField
              label="Hardware ID"
              inputMode="numeric"
              placeholder="0"
              {...field('erspanHardwareId')}
              hint="Tells several sources on this router apart. Only for version 2."
            />
          </SimpleGrid>
        </OptionalFieldset>
      )}
      {(shows('prefix6rd') || relayPrefix6rd) && (
        <OptionalFieldset legend="6rd" empty={!prefix6rd && !relayPrefix6rd}>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="IPv6 prefix of the provider"
              placeholder="2001:db8::/32"
              {...field('prefix6rd')}
              error={prefixError(prefix6rd, true)}
              hint={UNUSED}
            />
            <TextField
              label="IPv4 prefix of the provider"
              placeholder="192.0.2.0/24"
              {...field('relayPrefix6rd')}
              error={prefixError(relayPrefix6rd, false)}
              hint={UNUSED}
            />
          </SimpleGrid>
        </OptionalFieldset>
      )}
    </>
  )
}

import { Alert, SimpleGrid, Stack } from '@mantine/core'
import type { ReactNode } from 'react'
import { numberError } from '../../lib/fieldChecks'
import type { HasField } from '../../lib/formFields'
import {
  AUTOMATIC_MSS,
  eui64Error,
  interfaceIdError,
  mirrorError,
  mssError,
  type InterfaceOptions,
} from '../../lib/interfaceOptions'
import CheckField from '../CheckField'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

type Option = Exclude<
  keyof InterfaceOptions,
  'description' | 'disabled' | 'addresses' | 'vrf' | 'mtu' | 'mac' | 'prefixRequests' | `dhcp${string}`
>

interface InterfaceOptionFieldsProps {
  /** The name of the interface. */
  name: string
  values: InterfaceOptions
  update: (changed: Partial<InterfaceOptions>) => void
  hasField: HasField
  /** The options that this type of interface doesn't have. */
  without?: Option[]
}

const SOURCE_VALIDATION_HINT =
  'Drops packets whose sender would be answered through another interface. loose only checks that there is any route to the sender.'

/** The less common options that most types of interfaces share, in groups
 * that are closed while they are empty. */
export default function InterfaceOptionFields({
  name,
  values,
  update,
  hasField,
  without = [],
}: InterfaceOptionFieldsProps) {
  const has = (key: Option) => !without.includes(key) && hasField(values, key)
  const isEmpty = (...keys: Option[]) => keys.every((key) => values[key].toString() === '' || values[key] === false)
  const field = <K extends Option>(key: K) => ({
    value: values[key],
    onChange: (value: InterfaceOptions[K]) => update({ [key]: value } as Partial<InterfaceOptions>),
  })
  const group = (legend: string, keys: Option[], children: ReactNode) =>
    keys.some(has) && (
      <OptionalFieldset legend={legend} empty={isEmpty(...keys)}>
        <Stack gap="xs">{children}</Stack>
      </OptionalFieldset>
    )
  const mirrors = !isEmpty('mirrorIngress', 'mirrorEgress')
  const redirect = values.redirect.trim()

  return (
    <>
      {group(
        'Packet size of TCP (MSS)',
        ['mssIpv4', 'mssIpv6'],
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          {(['mssIpv4', 'mssIpv6'] as const).filter(has).map((key) => (
            <SuggestField
              key={key}
              label={key === 'mssIpv4' ? 'IPv4 MSS' : 'IPv6 MSS'}
              placeholder="unchanged"
              suggestions={[AUTOMATIC_MSS]}
              {...field(key)}
              error={mssError(values[key])}
              hint={`Helps if some websites don't load through this interface. ${AUTOMATIC_MSS} finds the right size by itself.`}
            />
          ))}
        </SimpleGrid>,
      )}

      {group(
        'IPv4 options',
        [
          'sourceValidationIpv4',
          'arpCacheTimeout',
          'noForwardingIpv4',
          'directedBroadcast',
          'proxyArp',
          'proxyArpPvlan',
          'arpAccept',
          'arpAnnounce',
          'arpIgnore',
          'noArpFilter',
          'noLinkDetect',
        ],
        <>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            {has('sourceValidationIpv4') && (
              <SelectField
                label="Check the IPv4 sender"
                options={['strict', 'loose', 'disable']}
                empty="Default (disable)"
                {...field('sourceValidationIpv4')}
                hint={SOURCE_VALIDATION_HINT}
              />
            )}
            {has('arpCacheTimeout') && (
              <TextField
                label="ARP timeout (seconds)"
                inputMode="numeric"
                placeholder="30"
                {...field('arpCacheTimeout')}
                error={numberError(values.arpCacheTimeout, 1, 86400)}
                hint="How long the router remembers which device has an address."
              />
            )}
          </SimpleGrid>
          {has('noForwardingIpv4') && (
            <CheckField
              label="Don't route IPv4"
              {...field('noForwardingIpv4')}
              hint="Devices behind this interface then only reach the router itself."
            />
          )}
          {has('directedBroadcast') && (
            <CheckField
              label="Forward broadcasts to this network"
              {...field('directedBroadcast')}
              hint="Such as Wake-on-LAN from another network."
            />
          )}
          {has('proxyArp') && (
            <CheckField
              label="Answer ARP for other networks"
              {...field('proxyArp')}
              hint="The router takes the packets for all addresses that it has a route to (proxy ARP)."
            />
          )}
          {has('proxyArpPvlan') && (
            <CheckField
              label="Answer ARP within this network"
              {...field('proxyArpPvlan')}
              hint="For devices in the same network that a switch keeps apart (private VLAN)."
            />
          )}
          {has('arpAccept') && (
            <CheckField
              label="Learn from unasked ARP messages"
              {...field('arpAccept')}
              hint="Remembers devices that announce themselves before the router needs them."
            />
          )}
          {has('arpAnnounce') && (
            <CheckField
              label="Ask with an address of the same network"
              {...field('arpAnnounce')}
              hint="Never uses the address of another interface in ARP requests."
            />
          )}
          {has('arpIgnore') && (
            <CheckField
              label="Answer ARP only for own addresses"
              {...field('arpIgnore')}
              hint="Ignores requests for addresses that the router has on another interface."
            />
          )}
          {has('noArpFilter') && (
            <CheckField
              label="Answer ARP on every interface"
              {...field('noArpFilter')}
              hint="Usually, only the interface that the router would use for the answer replies."
            />
          )}
          {has('noLinkDetect') && (
            <CheckField
              label="Ignore changes of the link"
              {...field('noLinkDetect')}
              hint="For an interface that loses its link now and then."
            />
          )}
        </>,
      )}

      {group(
        'IPv6 options',
        [
          'autoconf',
          'interfaceId',
          'eui64Prefixes',
          'noLinkLocal',
          'sourceValidationIpv6',
          'reachableTime',
          'acceptDad',
          'dadTransmits',
          'noForwardingIpv6',
        ],
        <>
          {has('autoconf') && (
            <CheckField
              label="Get an address by itself (SLAAC)"
              {...field('autoconf')}
              hint="From the router advertisements of another router in this network, such as that of the provider. Also sets the IPv6 default route."
            />
          )}
          {has('noLinkLocal') && (
            <CheckField
              label="No link-local address"
              {...field('noLinkLocal')}
              hint="Without the address that starts with fe80, most of IPv6 doesn't work on this interface."
            />
          )}
          {has('noForwardingIpv6') && (
            <CheckField
              label="Don't route IPv6"
              {...field('noForwardingIpv6')}
              hint="Devices behind this interface then only reach the router itself."
            />
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            {has('eui64Prefixes') && (
              <ListField
                label="Prefixes for automatic addresses"
                placeholder="2001:db8::/64"
                {...field('eui64Prefixes')}
                check={eui64Error}
                hint="The router makes its address in each of them from the MAC address (EUI-64)."
              />
            )}
            {has('interfaceId') && (
              <TextField
                label="End of the automatic address"
                placeholder="random"
                {...field('interfaceId')}
                error={interfaceIdError(values.interfaceId)}
                hint="Such as ::1, together with SLAAC."
              />
            )}
            {has('sourceValidationIpv6') && (
              <SelectField
                label="Check the IPv6 sender"
                options={['strict', 'loose', 'disable']}
                empty="Default (disable)"
                {...field('sourceValidationIpv6')}
                hint={SOURCE_VALIDATION_HINT}
              />
            )}
            {has('reachableTime') && (
              <TextField
                label="Neighbor timeout (seconds)"
                inputMode="numeric"
                placeholder="30"
                {...field('reachableTime')}
                error={numberError(values.reachableTime, 1, 86400)}
                hint="How long the router trusts that a device is still there."
              />
            )}
            {has('acceptDad') && (
              <SelectField
                label="Duplicate addresses"
                options={['0', '1', '2']}
                empty="Default (1)"
                {...field('acceptDad')}
                hint="0 doesn't check whether another device has the same address. 1 doesn't use such an address, and 2 switches IPv6 off if it is the link-local one."
              />
            )}
            {has('dadTransmits') && (
              <TextField
                label="Duplicate checks"
                inputMode="numeric"
                placeholder="1"
                {...field('dadTransmits')}
                error={/^\d*$/.test(values.dadTransmits.trim()) ? undefined : 'Enter a whole number.'}
                hint="How often the router asks before it uses an address. 0 doesn't ask."
              />
            )}
          </SimpleGrid>
        </>,
      )}

      {group(
        'Copy or redirect traffic',
        ['mirrorIngress', 'mirrorEgress', 'redirect'],
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            {has('mirrorIngress') && (
              <InterfaceField
                label="Copy incoming traffic to"
                placeholder="none"
                {...field('mirrorIngress')}
                error={mirrorError(values.mirrorIngress, name)}
                hint="For example to a port with a device that analyzes it."
              />
            )}
            {has('mirrorEgress') && (
              <InterfaceField
                label="Copy outgoing traffic to"
                placeholder="none"
                {...field('mirrorEgress')}
                error={mirrorError(values.mirrorEgress, name)}
              />
            )}
            {has('redirect') && (
              <InterfaceField
                label="Redirect incoming traffic to"
                placeholder="none"
                {...field('redirect')}
                error={values.redirect.trim() && mirrors && 'Not possible together with a copy.'}
                hint={
                  name.startsWith('veth')
                    ? "VyOS then can't change QoS any more: with a redirect or a copy on a virtual Ethernet interface, every commit with QoS fails."
                    : 'All of it takes the way through the other interface. With an input interface, QoS can shape it.'
                }
              />
            )}
          </SimpleGrid>
          {has('redirect') && redirect && !/^ifb\d+$/.test(redirect) && (
            <Alert color="yellow" py="xs">
              Everything that comes in through {name || 'this interface'} leaves through {redirect}, and the router doesn't
              handle it: {name || 'this interface'} is cut off.
            </Alert>
          )}
        </Stack>,
      )}
    </>
  )
}

import { Text } from '@mantine/core'
import InterfaceOptionFields from '../../components/interfaces/InterfaceOptionFields'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import { plainFormat } from '../../lib/interfaceConfigForm'
import type { InterfaceOptions } from '../../lib/interfaceOptions'

const LOOPBACK: VirtualInterfaceType<InterfaceOptions> = {
  node: 'loopback',
  kind: 'loopback interface',
  prefix: 'lo',
  only: 'lo',
  format: plainFormat,
  Options: (props) => (
    <InterfaceOptionFields
      {...props}
      without={[
        'mssIpv4',
        'mssIpv6',
        'arpCacheTimeout',
        'noForwardingIpv4',
        'directedBroadcast',
        'noArpFilter',
        'arpAccept',
        'arpAnnounce',
        'arpIgnore',
        'proxyArp',
        'proxyArpPvlan',
        'noLinkDetect',
        'autoconf',
        'interfaceId',
        'eui64Prefixes',
        'noLinkLocal',
        'reachableTime',
        'acceptDad',
        'dadTransmits',
        'sourceValidationIpv6',
        'noForwardingIpv6',
      ]}
    />
  ),
  without: ['dhcp', 'vrf', 'mtu', 'mac', 'disabled'],
  addressHint: 'More addresses for the router itself, with a prefix length such as /32. 127.0.0.1 and ::1 always stay.',
}

export default function LoopbackPage() {
  return (
    <>
      <Text size="sm" mb="md">
        The router talks to itself through this interface. There is only one, and it can't be deleted. An address that
        you add here works whichever connection fails.
      </Text>
      <VirtualInterfaces type={LOOPBACK} />
    </>
  )
}

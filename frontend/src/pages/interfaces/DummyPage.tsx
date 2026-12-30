import { Text } from '@mantine/core'
import InterfaceOptionFields from '../../components/interfaces/InterfaceOptionFields'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import NamespaceField from '../../components/interfaces/NamespaceField'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import { dummyFormat, type DummyValues } from '../../lib/dummyForm'

const DUMMY: VirtualInterfaceType<DummyValues> = {
  node: 'dummy',
  kind: 'dummy interface',
  prefix: 'dum',
  format: dummyFormat,
  Options: DummyOptions,
  without: ['dhcp'],
  addressHint: 'Addresses with a prefix length. For a single address, use /32, or /128 with IPv6.',
  mtuHint: () => 'The size of the largest packet in bytes.',
}

export default function DummyPage() {
  return (
    <>
      <Text size="sm" mb="md">
        A dummy interface has no port and is always up: good for an address of the router that has to work whichever of
        its connections fails, such as for routing protocols or a service.
      </Text>
      <VirtualInterfaces type={DUMMY} />
    </>
  )
}

function DummyOptions({ name, values, update, hasField }: TypeFieldsProps<DummyValues>) {
  return (
    <>
      <InterfaceOptionFields
        name={name}
        values={values}
        update={update}
        hasField={hasField}
        without={[
          'mssIpv4',
          'mssIpv6',
          'arpCacheTimeout',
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
          'reachableTime',
          'acceptDad',
          'dadTransmits',
          'sourceValidationIpv6',
        ]}
      />
      <NamespaceField
        name={name}
        value={values.namespace}
        onChange={(namespace) => update({ namespace })}
        hint="Moves the interface into a separate network stack, where the rest of the router can't use it. Add the namespace first, on the page Virtual Ethernet."
      />
    </>
  )
}

import { Alert, Anchor, List, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import InterfaceOptionFields from '../../components/interfaces/InterfaceOptionFields'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { plainFormat } from '../../lib/interfaceConfigForm'
import type { InterfaceOptions } from '../../lib/interfaceOptions'
import { parseInterfaces } from '../../lib/interfaceParse'
import { parseQosInterfaces } from '../../lib/qosInterfaceForm'
import { redirectedTo } from '../../lib/redirects'

const INPUT: VirtualInterfaceType<InterfaceOptions> = {
  node: 'input',
  kind: 'input interface',
  prefix: 'ifb',
  format: plainFormat,
  Options: (props) => (
    <InterfaceOptionFields
      {...props}
      without={[
        'mssIpv4',
        'mssIpv6',
        'arpCacheTimeout',
        'sourceValidationIpv4',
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
        'mirrorIngress',
        'mirrorEgress',
      ]}
    />
  ),
  without: ['addresses', 'dhcp', 'vrf', 'mtu', 'mac'],
}

export default function InputPage() {
  const { tree } = useQueuedConfig('interfaces').node((tree) => ({ tree }), ['interfaces'])
  const { policies } = useQueuedConfig('qos').node((qos) => ({ policies: parseQosInterfaces(qos) }), ['qos'])
  const lost = parseInterfaces(tree, 'input', plainFormat.parse)
    .filter(({ disabled }) => disabled)
    .flatMap(({ name }) => redirectedTo(name, tree).map((from) => ({ name, from })))

  return (
    <>
      <Text size="sm">
        An input interface lets you shape traffic that comes in, such as downloads. QoS can only shape what leaves an
        interface, so incoming traffic takes a detour through this one. Also called IFB.
      </Text>
      <List type="ordered" size="sm" my="md" listStyleType="decimal">
        <List.Item>Add an input interface here.</List.Item>
        <List.Item>
          Edit the interface where the traffic comes in, for example the{' '}
          <Anchor component={Link} to="/interfaces/ethernet" inherit>
            Ethernet port
          </Anchor>{' '}
          to the internet. Under “Copy or redirect traffic”, redirect its incoming traffic to the input interface.
        </List.Item>
        <List.Item>
          Under{' '}
          <Anchor component={Link} to="/qos/interfaces" inherit>
            QoS
          </Anchor>
          , give the input interface a policy for outgoing traffic.
        </List.Item>
      </List>
      {lost.length > 0 && (
        <Alert color="yellow" py="xs" mb="md">
          {lost.map(({ name, from }) => (
            <div key={from}>
              {name} is disabled, so everything that comes in through {from} is lost.
            </div>
          ))}
        </Alert>
      )}
      <VirtualInterfaces
        type={INPUT}
        columns={[
          {
            label: 'Traffic from',
            render: ({ name }) => redirectedTo(name, tree).join(', ') || 'nowhere yet',
            mono: true,
          },
          {
            label: 'QoS policy',
            render: ({ name }) => policies.find((iface) => iface.name === name)?.egress || 'none yet',
            mono: true,
          },
        ]}
      />
    </>
  )
}

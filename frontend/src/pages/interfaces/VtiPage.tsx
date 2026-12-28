import { Anchor, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import InterfaceOptionFields from '../../components/interfaces/InterfaceOptionFields'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { plainFormat, TUNNEL_ADDRESS_HINT } from '../../lib/interfaceConfigForm'
import type { InterfaceOptions } from '../../lib/interfaceOptions'
import { vtiUsers } from '../../lib/vtiUses'

const VTI: VirtualInterfaceType<InterfaceOptions> = {
  node: 'vti',
  kind: 'VTI interface',
  prefix: 'vti',
  format: plainFormat,
  Options: (props) => <InterfaceOptionFields {...props} without={['interfaceId', 'noLinkDetect']} />,
  without: ['dhcp', 'mac'],
  addressHint: TUNNEL_ADDRESS_HINT,
  mtuHint: () =>
    "The size of the largest packet in bytes. IPsec needs some of the 1500 of a usual line, so 1400 is a safe value. If websites don't load through the tunnel, also set the MSS below.",
}

export default function VtiPage() {
  const { node, data } = useQueuedConfig('vpn')
  const { vpn } = node((vpn) => ({ vpn }), ['vpn'])

  return (
    <>
      <Text size="sm" mb="md">
        A VTI gives an IPsec tunnel an interface of its own, so that routes decide what goes through it. Add one here,
        then choose it in the{' '}
        <Anchor component={Link} to="/vpn/ipsec-site-to-site" inherit>
          IPsec peer
        </Anchor>
        .
      </Text>
      <VirtualInterfaces
        type={VTI}
        columns={[
          {
            label: 'Used by',
            render: ({ name }) => {
              const users = vtiUsers(vpn, name)
              if (users.length === 0) return data && 'nothing'
              return users.map((user) => (
                <Anchor key={user.to + user.name} component={Link} to={user.to} inherit className="block">
                  {user.name}
                </Anchor>
              ))
            },
          },
        ]}
        // VyOS switches it on with the connection.
        stateColor={(name, up) => (up ? 'green' : vtiUsers(data?.data, name).some((user) => !user.disabled) ? 'red' : 'gray')}
      />
      <Text size="xs" c="dimmed" mt="xs">
        A VTI is only up while its IPsec peer is connected.
      </Text>
    </>
  )
}

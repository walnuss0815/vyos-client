import { Anchor, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { TunnelFields, TunnelOptions } from '../../components/interfaces/TunnelFields'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import { TUNNEL_ADDRESS_HINT } from '../../lib/interfaceConfigForm'
import { largestMtu, tunnelFormat, type TunnelValues } from '../../lib/tunnelForm'

const TUNNEL: VirtualInterfaceType<TunnelValues> = {
  node: 'tunnel',
  kind: 'tunnel',
  prefix: 'tun',
  format: tunnelFormat,
  Fields: TunnelFields,
  Options: TunnelOptions,
  without: ['dhcp', 'mac'],
  addressHint: TUNNEL_ADDRESS_HINT,
  defaultMtu: '1476',
  mtuHint(values) {
    const largest = largestMtu(values)
    return `The size of the largest packet in bytes.${
      largest ? ` Up to ${largest} fits through a usual line with 1500, and 8 less with PPPoE.` : ''
    } If websites don't load through the tunnel, also set the MSS below.`
  },
}

export default function TunnelsPage() {
  return (
    <>
      <Text size="sm" mb="md">
        Nothing in these tunnels is encrypted. For a secure connection, use{' '}
        <Anchor component={Link} to="/interfaces/wireguard" inherit>
          WireGuard
        </Anchor>{' '}
        or{' '}
        <Anchor component={Link} to="/vpn/ipsec-site-to-site" inherit>
          IPsec
        </Anchor>
        .
      </Text>
      <VirtualInterfaces
        type={TUNNEL}
        columns={[
          { label: 'Kind', render: ({ kind }) => kind.toUpperCase() },
          {
            label: 'From and to',
            render: ({ source, sourceInterface, remote }) => `${source || sourceInterface} → ${remote || 'any'}`,
            mono: true,
          },
        ]}
        stateColor={(_, up) => (up ? 'gray' : 'red')}
      />
      <Text size="xs" c="dimmed" mt="xs">
        “Up” only means that this side is ready. VyOS doesn't know whether the other side answers:{' '}
        <Anchor component={Link} to="/diagnostics/ping" inherit>
          ping
        </Anchor>{' '}
        its address in the tunnel.
      </Text>
    </>
  )
}

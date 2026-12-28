import { expect, it } from 'vitest'
import { delegatedAddresses } from './delegatedPrefix'
import type { InterfaceAddress, NetworkInterface } from './vyosApi'

const address = (text: string, more: Partial<InterfaceAddress> = {}): InterfaceAddress => ({
  family: 'inet6',
  address: text,
  prefixLen: 64,
  scope: 'global',
  ...more,
})
const live = (name: string, ...addresses: InterfaceAddress[]): NetworkInterface => ({
  name,
  mtu: 1500,
  operState: 'up',
  adminState: 'up',
  addresses,
})

it('finds the addresses from a prefix among the others', () => {
  const requests = [
    {
      id: '0',
      length: '56',
      networks: ['eth1', 'eth1.20', 'eth9'].map((name) => ({ name, part: '', address: '' })),
    },
  ]
  const config = {
    ethernet: {
      eth1: {
        address: ['192.0.2.1/24', 'FD00:0::1/64'],
        ipv6: { address: { eui64: '2001:db8:7::/64' } },
        vif: { '20': {} },
      },
    },
  }
  const interfaces = [
    live(
      'eth1',
      address('192.0.2.1', { family: 'inet', prefixLen: 24 }),
      address('fd00::1'),
      address('2001:db8:7::5054:ff:fe00:1'),
      address('2001:db8:8::9', { validSeconds: 600 }),
      address('2001:db8:aa00:5::1'),
      address('fe80::1', { scope: 'link' }),
    ),
    live('eth1.20'),
  ]
  expect(delegatedAddresses(requests, interfaces, config)).toEqual([
    { name: 'eth1', addresses: ['2001:db8:aa00:5::1/64'] },
    { name: 'eth1.20', addresses: [] },
    { name: 'eth9', addresses: [] },
  ])
})

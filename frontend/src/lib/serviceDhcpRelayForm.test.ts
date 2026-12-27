import { expect, it } from 'vitest'
import { dhcpRelayToOps, dhcpv6RelayToOps, parseDhcpRelay, parseDhcpv6Relay } from './serviceDhcpRelayForm'

const V4 = {
  'listen-interface': 'eth1',
  'upstream-interface': ['eth0'],
  server: ['192.0.2.1', '192.0.2.2'],
  'relay-options': { 'hop-count': '5' },
  disable: {},
}
const V6 = {
  'listen-interface': { eth1: { address: '2001:db8::1' }, eth2: {} },
  'upstream-interface': { eth0: { address: ['2001:db8:1::1', '2001:db8:1::2'] } },
  'use-interface-id-option': {},
}

it('reads the IPv4 relay and queues what changed', () => {
  expect(parseDhcpRelay(undefined)).toMatchObject({ enabled: false, disabled: false })
  const before = parseDhcpRelay(V4)
  expect(before).toEqual({
    enabled: true,
    disabled: true,
    servers: ['192.0.2.1', '192.0.2.2'],
    listenInterfaces: ['eth1'],
    upstreamInterfaces: ['eth0'],
    interfaces: [],
    hopCount: '5',
    maxSize: '',
    packetMode: '',
  })
  expect(dhcpRelayToOps(before, { ...before, servers: ['192.0.2.1'], hopCount: '', packetMode: 'append' })).toEqual([
    { op: 'delete', path: ['service', 'dhcp-relay', 'server'], value: '192.0.2.2' },
    { op: 'delete', path: ['service', 'dhcp-relay', 'relay-options', 'hop-count'] },
    { op: 'set', path: ['service', 'dhcp-relay', 'relay-options', 'relay-agents-packets'], value: 'append' },
  ])
})

it('reads the IPv6 relay and queues what changed', () => {
  const before = parseDhcpv6Relay(V6)
  expect(before).toEqual({
    enabled: true,
    disabled: false,
    listenInterfaces: [
      { name: 'eth1', address: '2001:db8::1' },
      { name: 'eth2', address: '' },
    ],
    upstreamInterfaces: [{ name: 'eth0', addresses: ['2001:db8:1::1', '2001:db8:1::2'] }],
    maxHopCount: '',
    useInterfaceId: true,
  })
  expect(dhcpv6RelayToOps(before, before)).toEqual([])
  const after = {
    ...before,
    useInterfaceId: false,
    listenInterfaces: [{ name: 'eth1', address: '' }],
    upstreamInterfaces: [
      { name: 'eth0', addresses: ['2001:db8:1::1'] },
      { name: 'eth3', addresses: ['2001:db8:2::1'] },
    ],
  }
  const path = ['service', 'dhcpv6-relay']
  expect(dhcpv6RelayToOps(before, after)).toEqual([
    { op: 'delete', path: [...path, 'use-interface-id-option'] },
    { op: 'delete', path: [...path, 'listen-interface', 'eth2'] },
    { op: 'delete', path: [...path, 'listen-interface', 'eth1', 'address'] },
    { op: 'delete', path: [...path, 'upstream-interface', 'eth0', 'address'], value: '2001:db8:1::2' },
    { op: 'set', path: [...path, 'upstream-interface', 'eth3', 'address'], value: '2001:db8:2::1', additive: true },
  ])
})

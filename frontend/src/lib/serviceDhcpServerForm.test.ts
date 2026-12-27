import { expect, it } from 'vitest'
import {
  BLANK_DHCP_NETWORK,
  BLANK_DHCP_SUBNET,
  blankDhcpRange,
  dhcpNetworkToOps,
  dhcpSubnetToOps,
  parseDhcpNetworks,
  parseDhcpServer,
} from './serviceDhcpServerForm'

const LAN = ['service', 'dhcp-server', 'shared-network-name', 'LAN']
const CIDR = '192.0.2.0/24'
const SUBNET = [...LAN, 'subnet', CIDR]
const NODE = {
  disable: {},
  'shared-network-name': {
    LAN: {
      authoritative: {},
      option: { 'name-server': ['192.0.2.1', '192.0.2.2'], 'wins-server': '192.0.2.3' },
      subnet: {
        [CIDR]: {
          'subnet-id': '7',
          lease: '3600',
          option: { 'default-router': '192.0.2.1' },
          exclude: '192.0.2.110',
          range: { 0: { start: '192.0.2.100', stop: '192.0.2.199' } },
          'static-mapping': { printer: { mac: '02:00:00:00:00:01', 'ip-address': '192.0.2.10', disable: {} } },
        },
      },
    },
  },
}
const network = parseDhcpNetworks(NODE)[0]
const subnet = network.subnets[0]

it('reads the server, networks and subnets', () => {
  expect(parseDhcpServer(undefined)).toEqual({ enabled: false, disabled: false })
  expect(parseDhcpServer({})).toEqual({ enabled: true, disabled: false })
  expect(parseDhcpServer(NODE)).toEqual({ enabled: true, disabled: true })
  expect(parseDhcpNetworks(undefined)).toEqual([])
  expect(network).toEqual({
    ...BLANK_DHCP_NETWORK,
    name: 'LAN',
    authoritative: true,
    nameServers: ['192.0.2.1', '192.0.2.2'],
    subnets: [
      {
        ...BLANK_DHCP_SUBNET,
        name: CIDR,
        subnetId: '7',
        lease: '3600',
        defaultRouter: '192.0.2.1',
        excludes: ['192.0.2.110'],
        ranges: [{ name: '0', start: '192.0.2.100', stop: '192.0.2.199' }],
        reservations: [{ name: 'printer', mac: '02:00:00:00:00:01', duid: '', address: '192.0.2.10', disabled: true }],
      },
    ],
  })
})

it('changes only what differs in a network', () => {
  expect(dhcpNetworkToOps('LAN', network, network)).toEqual([])
  expect(
    dhcpNetworkToOps('LAN', network, { ...network, authoritative: false, nameServers: ['192.0.2.2'], domainName: 'lan' }),
  ).toEqual([
    { op: 'delete', path: [...LAN, 'option', 'name-server'], value: '192.0.2.1' },
    { op: 'set', path: [...LAN, 'option', 'domain-name'], value: 'lan' },
    { op: 'delete', path: [...LAN, 'authoritative'] },
  ])
})

it('changes ranges, exceptions and reservations of a subnet', () => {
  expect(dhcpSubnetToOps('LAN', CIDR, subnet, subnet)).toEqual([])
  expect(
    dhcpSubnetToOps('LAN', CIDR, subnet, {
      ...subnet,
      lease: '',
      excludes: [],
      ranges: [
        { ...subnet.ranges[0], stop: '192.0.2.149' },
        { name: '1', start: '192.0.2.150', stop: '192.0.2.160' },
      ],
      reservations: [],
    }),
  ).toEqual([
    { op: 'delete', path: [...SUBNET, 'lease'] },
    { op: 'delete', path: [...SUBNET, 'exclude'], value: '192.0.2.110' },
    { op: 'set', path: [...SUBNET, 'range', '0', 'stop'], value: '192.0.2.149' },
    { op: 'set', path: [...SUBNET, 'range', '1', 'start'], value: '192.0.2.150' },
    { op: 'set', path: [...SUBNET, 'range', '1', 'stop'], value: '192.0.2.160' },
    { op: 'delete', path: [...SUBNET, 'static-mapping', 'printer'] },
  ])
})

it('numbers new ranges from 0', () => {
  expect(blankDhcpRange([]).name).toBe('0')
  expect(blankDhcpRange([{ name: '4', start: '', stop: '' }, { name: 'phones', start: '', stop: '' }]).name).toBe('5')
})

import { describe, expect, it } from 'vitest'
import { nextSubnetId, subnetIdError } from './dhcpSubnetIds'
import {
  BLANK_DHCPV6_NETWORK,
  BLANK_DHCPV6_SUBNET,
  blankDhcpv6Range,
  blankDhcpv6Reservation,
  dhcpv6NetworkToOps,
  dhcpv6ServerToOps,
  dhcpv6SubnetToOps,
  parseDhcpv6Networks,
  parseDhcpv6Server,
} from './serviceDhcpv6ServerForm'

const CIDR = '2001:db8::/64'
const NODE = {
  disable: {},
  preference: '10',
  'global-parameters': { 'name-server': '2001:db8::53' },
  'shared-network-name': {
    LAN: {
      description: 'Office',
      option: { 'domain-search': 'example.com', 'sip-server': '2001:db8::5060' },
      subnet: {
        [CIDR]: {
          'subnet-id': '7',
          'lease-time': { default: '3600' },
          range: { 1: { start: '2001:db8::100', stop: '2001:db8::1ff' } },
          'static-mapping': { printer: { duid: '00:01', 'ipv6-address': '2001:db8::10' } },
          'prefix-delegation': { prefix: { '2001:db8:1::': { 'prefix-length': '48', 'delegated-length': '56' } } },
        },
      },
    },
  },
}

it('reads the settings, networks and subnets', () => {
  expect(parseDhcpv6Server(undefined)).toMatchObject({ enabled: false, disabled: false })
  expect(parseDhcpv6Server(NODE)).toEqual({
    enabled: true,
    disabled: true,
    listenInterfaces: [],
    nameServers: ['2001:db8::53'],
    preference: '10',
    logLevel: '',
    disableRouteAutoinstall: false,
  })
  expect(parseDhcpv6Networks(NODE)).toEqual([
    {
      ...BLANK_DHCPV6_NETWORK,
      name: 'LAN',
      description: 'Office',
      domainSearch: ['example.com'],
      sipServers: ['2001:db8::5060'],
      subnets: [
        {
          ...BLANK_DHCPV6_SUBNET,
          name: CIDR,
          subnetId: '7',
          leaseDefault: '3600',
          ranges: [{ ...blankDhcpv6Range([]), start: '2001:db8::100', stop: '2001:db8::1ff' }],
          reservations: [
            { ...blankDhcpv6Reservation(), name: 'printer', duid: '00:01', addresses: ['2001:db8::10'] },
          ],
          delegations: [
            {
              prefix: '2001:db8:1::',
              prefixLength: '48',
              delegatedLength: '56',
              excludedPrefix: '',
              excludedPrefixLength: '',
            },
          ],
        },
      ],
    },
  ])
})

describe.each([[['service']], [['vrf', 'name', 'red', 'service']]])('at %j', (base) => {
  const PATH = [...base, 'dhcpv6-server']
  const LAN = [...PATH, 'shared-network-name', 'LAN']
  const SUBNET = [...LAN, 'subnet', CIDR]

  it('queues changes of the settings and a network', () => {
    const server = parseDhcpv6Server(NODE)
    expect(dhcpv6ServerToOps(base, server, { ...server, preference: '', nameServers: [] })).toEqual([
      { op: 'delete', path: [...PATH, 'global-parameters', 'name-server'], value: '2001:db8::53' },
      { op: 'delete', path: [...PATH, 'preference'] },
    ])
    const [network] = parseDhcpv6Networks(NODE)
    expect(dhcpv6NetworkToOps(base, 'LAN', network, network)).toEqual([])
    expect(dhcpv6NetworkToOps(base, 'LAN', network, { ...network, interface: 'eth1', disabled: true })).toEqual([
      { op: 'set', path: [...LAN, 'interface'], value: 'eth1' },
      { op: 'set', path: [...LAN, 'disable'] },
    ])
  })

  describe('dhcpv6SubnetToOps', () => {
    const [before] = parseDhcpv6Networks(NODE)[0].subnets

    it('queues only what changed, also in the lists', () => {
      expect(dhcpv6SubnetToOps(base, 'LAN', CIDR, before, before)).toEqual([])
      const after = {
        ...before,
        leaseDefault: '',
        ranges: [...before.ranges, { ...blankDhcpv6Range(before.ranges), prefix: '2001:db8::1000/120' }],
        reservations: [{ ...before.reservations[0], addresses: ['2001:db8::11'] }],
      }
      expect(dhcpv6SubnetToOps(base, 'LAN', CIDR, before, after)).toEqual([
        { op: 'delete', path: [...SUBNET, 'lease-time', 'default'] },
        { op: 'set', path: [...SUBNET, 'range', '2', 'prefix'], value: '2001:db8::1000/120' },
        {
          op: 'set',
          path: [...SUBNET, 'static-mapping', 'printer', 'ipv6-address'],
          value: '2001:db8::11',
          additive: true,
        },
        { op: 'delete', path: [...SUBNET, 'static-mapping', 'printer', 'ipv6-address'], value: '2001:db8::10' },
      ])
    })

    it('has the same options in the subnet, a range and a reservation', () => {
      const options = { sipServers: ['sip.example.com'], captivePortal: 'https://portal.example.com' }
      const after = {
        ...before,
        ...options,
        ranges: [{ ...before.ranges[0], ...options }],
        reservations: [{ ...before.reservations[0], ...options }],
      }
      const ops = dhcpv6SubnetToOps(base, 'LAN', CIDR, before, after)
      expect(ops).toEqual(
        [SUBNET, [...SUBNET, 'range', '1'], [...SUBNET, 'static-mapping', 'printer']].flatMap((path) => [
          { op: 'set', path: [...path, 'option', 'sip-server'], value: 'sip.example.com', additive: true },
          { op: 'set', path: [...path, 'option', 'captive-portal'], value: 'https://portal.example.com' },
        ]),
      )
    })

    it('leaves no empty vendor option, which VyOS rejects', () => {
      const cisco = { ...before, ciscoTftpServers: ['2001:db8::69'] }
      expect(dhcpv6SubnetToOps(base, 'LAN', CIDR, cisco, before)).toEqual([
        { op: 'delete', path: [...SUBNET, 'option', 'vendor-option'] },
      ])
    })

    it('leaves no empty prefix delegation, which VyOS rejects', () => {
      expect(dhcpv6SubnetToOps(base, 'LAN', CIDR, before, { ...before, delegations: [] })).toEqual([
        { op: 'delete', path: [...SUBNET, 'prefix-delegation'] },
      ])
    })
  })
})

it('gives every new range a free number, also before a commit', () => {
  const first = blankDhcpv6Range([])
  const second = blankDhcpv6Range([first])
  expect([first.name, second.name, blankDhcpv6Range([{ ...first, name: 'guests' }, second]).name]).toEqual([
    '1',
    '2',
    '3',
  ])
})

it('suggests and checks subnet IDs', () => {
  const others = [
    { name: 'a', subnetId: '3' },
    { name: 'b', subnetId: '' },
  ]
  expect(nextSubnetId([])).toBe('1')
  expect(nextSubnetId(others)).toBe('4')
  expect(subnetIdError('4', others)).toBeUndefined()
  expect(subnetIdError('3', others)).toBe('Already used by a.')
  expect(subnetIdError('', others)).toBe('Enter a number from 1 to 4294967294.')
})

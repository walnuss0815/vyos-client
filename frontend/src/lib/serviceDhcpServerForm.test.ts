import { describe, expect, it } from 'vitest'
import {
  BLANK_DHCP_NETWORK,
  BLANK_DHCP_SERVER,
  BLANK_DHCP_SUBNET,
  blankDhcpRange,
  blankDhcpReservation,
  dhcpNetworkToOps,
  dhcpServerToOps,
  dhcpSubnetToOps,
  parseDhcpNetworks,
  parseDhcpServer,
} from './serviceDhcpServerForm'

const CIDR = '192.0.2.0/24'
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
  expect(parseDhcpServer(undefined)).toMatchObject({ enabled: false, disabled: false })
  expect(parseDhcpServer({})).toMatchObject({ enabled: true, disabled: false })
  expect(parseDhcpServer(NODE)).toEqual({ ...BLANK_DHCP_SERVER, enabled: true, disabled: true })
  expect(parseDhcpNetworks(undefined)).toEqual([])
  expect(network).toEqual({
    ...BLANK_DHCP_NETWORK,
    name: 'LAN',
    authoritative: true,
    nameServers: ['192.0.2.1', '192.0.2.2'],
    winsServers: ['192.0.2.3'],
    subnets: [
      {
        ...BLANK_DHCP_SUBNET,
        name: CIDR,
        subnetId: '7',
        lease: '3600',
        defaultRouter: '192.0.2.1',
        excludes: ['192.0.2.110'],
        ranges: [{ ...blankDhcpRange([]), start: '192.0.2.100', stop: '192.0.2.199' }],
        reservations: [
          {
            ...blankDhcpReservation(),
            name: 'printer',
            mac: '02:00:00:00:00:01',
            address: '192.0.2.10',
            disabled: true,
          },
        ],
      },
    ],
  })
})

describe.each([[['service']], [['vrf', 'name', 'red', 'service']]])('at %j', (base) => {
  const LAN = [...base, 'dhcp-server', 'shared-network-name', 'LAN']
  const SUBNET = [...LAN, 'subnet', CIDR]

  it('changes only what differs in a network', () => {
    expect(dhcpNetworkToOps(base, 'LAN', network, network)).toEqual([])
    expect(
      dhcpNetworkToOps(base, 'LAN', network, { ...network, authoritative: false, nameServers: ['192.0.2.2'], domainName: 'lan' }),
    ).toEqual([
      { op: 'delete', path: [...LAN, 'option', 'name-server'], value: '192.0.2.1' },
      { op: 'set', path: [...LAN, 'option', 'domain-name'], value: 'lan' },
      { op: 'delete', path: [...LAN, 'authoritative'] },
    ])
  })

  it('changes ranges, exceptions and reservations of a subnet', () => {
    expect(dhcpSubnetToOps(base, 'LAN', CIDR, subnet, subnet)).toEqual([])
    expect(
      dhcpSubnetToOps(base, 'LAN', CIDR, subnet, {
        ...subnet,
        lease: '',
        excludes: [],
        ranges: [
          { ...subnet.ranges[0], stop: '192.0.2.149' },
          { ...blankDhcpRange(subnet.ranges), start: '192.0.2.150', stop: '192.0.2.160' },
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
    expect(
      blankDhcpRange([
        { ...blankDhcpRange([]), name: '4' },
        { ...blankDhcpRange([]), name: 'phones' },
      ]).name,
    ).toBe('5')
  })

  it('has the same options in a network, subnet, range and reservation', () => {
    const options = { bootFile: 'ipxe.efi', routes: [{ network: '10.0.0.0/8', router: '192.0.2.2' }] }
    const optionOps = (path: string[]) => [
      { op: 'set', path: [...path, 'option', 'bootfile-name'], value: 'ipxe.efi' },
      { op: 'set', path: [...path, 'option', 'static-route', '10.0.0.0/8', 'next-hop'], value: '192.0.2.2' },
    ]
    expect(dhcpNetworkToOps(base, 'LAN', network, { ...network, ...options })).toEqual(optionOps(LAN))
    const after = {
      ...subnet,
      ...options,
      ranges: [{ ...subnet.ranges[0], ...options }],
      reservations: [{ ...subnet.reservations[0], ...options }],
    }
    expect(dhcpSubnetToOps(base, 'LAN', CIDR, subnet, after)).toEqual(
      [SUBNET, [...SUBNET, 'range', '0'], [...SUBNET, 'static-mapping', 'printer']].flatMap(optionOps),
    )
    // And back: what was queued is removed again, and nothing else.
    expect(dhcpSubnetToOps(base, 'LAN', CIDR, after, subnet).map(({ op, path }) => [op, path.at(-1)])).toEqual(
      Array(3).fill([
        ['delete', 'bootfile-name'],
        ['delete', '10.0.0.0/8'],
      ]).flat(),
    )
  })

  it('changes the settings, and leaves nothing of the high availability', () => {
    const PATH = [...base, 'dhcp-server']
    const ha = { ...BLANK_DHCP_SERVER, haRole: 'primary', haPeerName: 'router2' }
    expect(dhcpServerToOps(base, BLANK_DHCP_SERVER, { ...ha, hostNames: true, listenInterfaces: ['eth1'] })).toEqual([
      { op: 'set', path: [...PATH, 'listen-interface'], value: 'eth1', additive: true },
      { op: 'set', path: [...PATH, 'hostfile-update'] },
      { op: 'set', path: [...PATH, 'high-availability', 'status'], value: 'primary' },
      { op: 'set', path: [...PATH, 'high-availability', 'name'], value: 'router2' },
    ])
    expect(dhcpServerToOps(base, ha, BLANK_DHCP_SERVER)).toEqual([{ op: 'delete', path: [...PATH, 'high-availability'] }])
  })
})

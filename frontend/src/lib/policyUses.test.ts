import { describe, expect, it } from 'vitest'
import type { PolicyNode } from './policyParse'
import { policyUses } from './policyUses'

const CONFIG = {
  policy: {
    'prefix-list': { X: { rule: { '10': { prefix: '10.0.0.0/8' } } } },
    'route-map': {
      X: { description: 'X', rule: { '10': { call: 'X' } } },
      ipv6: { rule: { '10': { match: { ip: { address: { 'prefix-list': 'X' } } } } } },
      ALL: {
        rule: {
          '10': {
            call: 'X',
            match: {
              'as-path': 'X',
              community: { 'community-list': 'X' },
              extcommunity: 'X',
              'large-community': { 'large-community-list': 'X' },
              ip: { nexthop: { 'access-list': '10' }, 'route-source': { 'prefix-list': 'X' } },
              ipv6: { address: { 'access-list': '10' }, nexthop: { 'prefix-list': 'X' } },
            },
          },
          '20': { set: { community: { delete: 'X', add: 'X' }, 'large-community': { delete: 'X' } } },
        },
      },
    },
  },
  protocols: {
    static: { 'route-map': 'X' },
    bgp: {
      neighbor: {
        '192.0.2.1': {
          description: 'X',
          'address-family': {
            'ipv4-unicast': {
              'route-map': { import: 'X' },
              'distribute-list': { export: '10' },
              'filter-list': { import: 'X' },
            },
            'ipv6-unicast': { 'prefix-list': { export: 'X' } },
          },
        },
      },
      'peer-group': { 'ipv6-peers': { 'address-family': { 'ipv4-unicast': { 'prefix-list': { import: 'X' } } } } },
      'address-family': { 'ipv4-unicast': { 'route-map': { vpn: { import: 'X' } } } },
    },
    ospf: { 'access-list': { '10': { export: 'bgp' } }, area: { '0': { 'import-list': '10' } } },
    ospfv3: { area: { '0': { 'export-list': '10' } } },
    isis: { 'fast-reroute': { lfa: { remote: { 'prefix-list': { X: { high: {} } } } } } },
    rip: {
      'route-map': 'X',
      'network-distance': { '192.0.2.0/24': { 'access-list': '10' } },
      'distribute-list': { interface: { eth1: { 'prefix-list': { in: 'X' } } } },
    },
    ripng: { redistribute: { static: { 'route-map': 'X' } }, 'distribute-list': { 'access-list': { out: '10' } } },
    babel: {
      'distribute-list': {
        ipv4: { 'prefix-list': { out: 'X' } },
        ipv6: { interface: { eth1: { 'access-list': { in: '10' }, 'prefix-list': { in: 'X' } } } },
      },
    },
    mpls: {
      ldp: {
        allocation: { ipv4: { 'access-list': '30' }, ipv6: { 'access-list6': '10' } },
        import: {
          ipv4: { 'import-filter': { 'filter-access-list': '31', 'neighbor-access-list': '32' } },
          ipv6: { 'import-filter': { 'filter-access-list6': '31', 'neighbor-access-list6': '32' } },
        },
        export: {
          ipv4: { 'export-filter': { 'filter-access-list': '33', 'neighbor-access-list': '34' } },
          ipv6: { 'export-filter': { 'filter-access-list6': '33', 'neighbor-access-list6': '34' } },
        },
      },
    },
  },
  system: { ip: { protocol: { bgp: { 'route-map': 'X' } } } },
  vrf: { name: { ipv6: { protocols: { rip: { 'distribute-list': { 'access-list': { in: '10' } } } } } } },
}

describe('policyUses', () => {
  it.each<[PolicyNode, string, string[]]>([
    [
      'route-map',
      'X',
      [
        'Policy: Route map ALL rule 10',
        'protocols static route-map',
        'BGP: Neighbor 192.0.2.1',
        'BGP: IPv4 routes',
        'Protocols: RIP settings',
        'Protocols: RIPng settings',
        'System: IPv4 options',
      ],
    ],
    [
      'prefix-list',
      'X',
      [
        'Policy: Route map ipv6 rule 10',
        'Policy: Route map ALL rule 10',
        'BGP: Peer group ipv6-peers',
        'Protocols: IS-IS settings',
        'Protocols: RIP settings',
        'Protocols: Babel settings',
      ],
    ],
    ['prefix-list6', 'X', ['Policy: Route map ALL rule 10', 'BGP: Neighbor 192.0.2.1', 'Protocols: Babel settings']],
    ['as-path-list', 'X', ['Policy: Route map ALL rule 10', 'BGP: Neighbor 192.0.2.1']],
    ['community-list', 'X', ['Policy: Route map ALL rule 10', 'Policy: Route map ALL rule 20']],
    ['extcommunity-list', 'X', ['Policy: Route map ALL rule 10']],
    ['large-community-list', 'X', ['Policy: Route map ALL rule 10', 'Policy: Route map ALL rule 20']],
    [
      'access-list',
      '10',
      [
        'Policy: Route map ALL rule 10',
        'BGP: Neighbor 192.0.2.1',
        'Protocols: OSPF settings',
        'Protocols: OSPF area 0',
        'Protocols: RIP settings',
        'Interfaces: VRF ipv6',
      ],
    ],
    [
      'access-list6',
      '10',
      [
        'Policy: Route map ALL rule 10',
        'Protocols: OSPFv3 area 0',
        'Protocols: RIPng settings',
        'Protocols: Babel settings',
        'Protocols: LDP settings',
      ],
    ],
    ...['30', '31', '32', '33', '34'].map((name): [PolicyNode, string, string[]] => [
      'access-list',
      name,
      ['Protocols: LDP settings'],
    ]),
    ...['31', '32', '33', '34'].map((name): [PolicyNode, string, string[]] => [
      'access-list6',
      name,
      ['Protocols: LDP settings'],
    ]),
    ['route-map', 'Y', []],
  ])('finds what uses the %s %s', (node, name, expected) => {
    expect(policyUses(CONFIG, node, name)).toEqual(expected)
  })

  it('finds nothing without a configuration', () => {
    expect(policyUses(undefined, 'route-map', 'X')).toEqual([])
  })
})

it.each<[PolicyNode, string[], string]>([
  ['route-map', ['default-information', 'originate', 'route-map'], 'OSPF settings'],
  ['route-map', ['redistribute', 'static', 'route-map'], 'OSPF redistribution of static'],
  ['route-map', ['redistribute', 'table', '100', 'route-map'], 'OSPF redistribution of table 100'],
  ['access-list', ['area', '1', 'import-list'], 'OSPF area 1'],
  ['access-list', ['area', '1', 'export-list'], 'OSPF area 1'],
  ['access-list6', ['area', '1', 'export-list'], 'OSPFv3 area 1'],
  ['route-map', ['redistribute', 'ripng', 'route-map'], 'OSPFv3 redistribution of ripng'],
])('finds a %s of OSPF at %j, also in a VRF', (node, path, title) => {
  const version = title.split(' ')[0].toLowerCase()
  const protocols = { [version]: path.reduceRight<unknown>((value, key) => ({ [key]: value }), '10') }
  expect(policyUses({ protocols }, node, '10')).toEqual([`Protocols: ${title}`])
  expect(policyUses({ vrf: { name: { red: { protocols } } } }, node, '10')).toEqual([`Protocols: VRF red ${title}`])
})

it.each<[PolicyNode, string, string[], string]>([
  ['prefix-list', 'pim', ['ssm', 'prefix-list'], 'PIM settings'],
  ['prefix-list', 'pim', ['register-accept-list', 'prefix-list'], 'PIM settings'],
  ['prefix-list', 'pim', ['spt-switchover', 'infinity-and-beyond', 'prefix-list'], 'PIM settings'],
  ['prefix-list6', 'pim6', ['rp', 'address', '2001:db8::1', 'prefix-list6'], 'PIM for IPv6 rendezvous point 2001:db8::1'],
])('finds a %s of %s at %j', (node, version, path, title) => {
  const protocols = { [version]: path.reduceRight<unknown>((value, key) => ({ [key]: value }), 'X') }
  expect(policyUses({ protocols }, node, 'X')).toEqual([`Protocols: ${title}`])
})

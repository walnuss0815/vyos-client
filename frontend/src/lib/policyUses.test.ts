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
    mpls: { ldp: { allocation: { ipv6: { 'access-list6': '10' } } } },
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
        'Protocols: BGP neighbor 192.0.2.1',
        'protocols bgp address-family ipv4-unicast route-map vpn import',
        'System: IPv4 options',
      ],
    ],
    [
      'prefix-list',
      'X',
      [
        'Policy: Route map ipv6 rule 10',
        'Policy: Route map ALL rule 10',
        'Protocols: BGP peer group ipv6-peers',
        'protocols isis fast-reroute lfa remote prefix-list',
      ],
    ],
    ['prefix-list6', 'X', ['Policy: Route map ALL rule 10', 'Protocols: BGP neighbor 192.0.2.1']],
    ['as-path-list', 'X', ['Policy: Route map ALL rule 10', 'Protocols: BGP neighbor 192.0.2.1']],
    ['community-list', 'X', ['Policy: Route map ALL rule 10', 'Policy: Route map ALL rule 20']],
    ['extcommunity-list', 'X', ['Policy: Route map ALL rule 10']],
    ['large-community-list', 'X', ['Policy: Route map ALL rule 10', 'Policy: Route map ALL rule 20']],
    [
      'access-list',
      '10',
      [
        'Policy: Route map ALL rule 10',
        'Protocols: BGP neighbor 192.0.2.1',
        'protocols ospf access-list',
        'Protocols: OSPF area 0',
        'Interfaces: VRF ipv6',
      ],
    ],
    [
      'access-list6',
      '10',
      ['Policy: Route map ALL rule 10', 'Protocols: OSPFv3 area 0', 'protocols mpls ldp allocation ipv6 access-list6'],
    ],
    ['route-map', 'Y', []],
  ])('finds what uses the %s %s', (node, name, expected) => {
    expect(policyUses(CONFIG, node, name)).toEqual(expected)
  })

  it('finds nothing without a configuration', () => {
    expect(policyUses(undefined, 'route-map', 'X')).toEqual([])
  })
})

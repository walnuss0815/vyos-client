import { expect, it } from 'vitest'
import { vrfUses } from './vrfUses'

const imports = (vrf: string | string[]) => ({
  protocols: { bgp: { 'address-family': { 'ipv4-unicast': { import: { vrf } } } } },
})
const CONFIG = {
  interfaces: { ethernet: { eth1: { vrf: 'red' }, eth2: { vrf: 'redder', description: 'red' } } },
  policy: { 'route-map': { IN: { rule: { '10': { match: { 'source-vrf': 'red' } } } } } },
  protocols: { bfd: { peer: { '192.0.2.1': { vrf: 'red' }, '192.0.2.2': {} } } },
  service: { ntp: { vrf: 'red' }, ssh: { vrf: ['default', 'red'] } },
  vrf: { name: { red: { table: '100', service: { 'dhcp-server': { 'listen-interface': 'red' } }, ...imports('red') }, blue: imports(['red', 'green']), green: imports('blue') } },
}

it('finds everything outside of a VRF that uses it', () => {
  expect(vrfUses(CONFIG, 'red')).toEqual([
    'Interfaces: Ethernet port eth1',
    'Policy: Route map IN rule 10',
    'Protocols: BFD peer 192.0.2.1',
    'NTP: Settings',
    'SSH: Settings',
    'BGP: VRF blue IPv4 routes',
  ])
  expect(vrfUses(CONFIG, 'gray')).toEqual([])
  expect(vrfUses(undefined, 'red')).toEqual([])
})

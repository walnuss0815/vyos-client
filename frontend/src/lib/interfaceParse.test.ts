import { describe, expect, it } from 'vitest'
import { asString, child } from './configTree'
import {
  defaultRouteInterfaces,
  interfacePath,
  interfacesUnder,
  isConfiguredInterface,
  parseInterfaceNames,
  parseInterfaces,
  parseVlans,
  parseVrfs,
  vlanPath,
  vrfPath,
} from './interfaceParse'

const parse = (node: unknown) => ({ description: asString(child(node, 'description')) })
const INTERFACES = {
  ethernet: {
    eth10: {},
    eth2: { description: 'LAN', vif: { '100': { description: 'Guests' }, '20': {} } },
    eth3: { vif: { '5': {} } },
  },
  bonding: { bond0: {} },
}

describe('parseInterfaces', () => {
  it('reads the interfaces of one type, sorted by number', () => {
    expect(parseInterfaces(INTERFACES, 'ethernet', parse)).toEqual([
      { name: 'eth2', description: 'LAN' },
      { name: 'eth3', description: undefined },
      { name: 'eth10', description: undefined },
    ])
    expect(parseInterfaces(INTERFACES, 'bridge', parse)).toEqual([])
    expect(parseInterfaces(undefined, 'bridge', parse)).toEqual([])
  })
})

describe('parseVlans', () => {
  it('reads the VLANs of all interfaces of one type, sorted by ID', () => {
    expect(parseVlans(INTERFACES, 'ethernet', parse)).toEqual([
      { parent: 'eth3', id: '5', type: 'vif', description: undefined },
      { parent: 'eth2', id: '20', type: 'vif', description: undefined },
      { parent: 'eth2', id: '100', type: 'vif', description: 'Guests' },
    ])
    expect(parseVlans(INTERFACES, 'bonding', parse)).toEqual([])
  })

  it('reads VLANs in VLANs after their outer one', () => {
    const interfaces = { ethernet: { eth0: { vif: { '101': {} }, 'vif-s': { '100': { 'vif-c': { '20': {}, '3': {} } } } } } }
    const vlans = parseVlans(interfaces, 'ethernet', () => ({}))
    expect(vlans.map(({ id, type }) => [id, type])).toEqual([
      ['100', 'vif-s'],
      ['100.3', 'vif-c'],
      ['100.20', 'vif-c'],
      ['101', 'vif'],
    ])
    expect(vlanPath('ethernet', vlans[1])).toEqual(['interfaces', 'ethernet', 'eth0', 'vif-s', '100', 'vif-c', '3'])
  })
})

describe('interfacesUnder', () => {
  const interfaces = {
    ethernet: { eth1: { vif: { '50': {} } }, eth2: {}, eth3: {}, eth4: {} },
    bonding: { bond0: { member: { interface: ['eth2', 'eth3'] } }, bond1: { member: { interface: 'eth4' } } },
    bridge: { br0: { member: { interface: { 'bond0.20': {}, eth1: {} } } } },
  }

  it.each([
    ['eth1', ['eth1']],
    ['eth1.50', ['eth1.50', 'eth1']],
    ['eth1.100.200', ['eth1.100.200', 'eth1.100', 'eth1']],
    ['bond1', ['bond1', 'eth4']],
    ['bond0.30', ['bond0.30', 'bond0', 'eth2', 'eth3']],
    ['br0.70', ['br0.70', 'br0', 'bond0.20', 'eth1', 'bond0', 'eth2', 'eth3']],
  ])('finds what %s runs over', (name, expected) => {
    expect(interfacesUnder(name, interfaces)).toEqual(expected)
  })

  it('follows the interface of a VRRP group with rfc3768-compatibility to the one below', () => {
    const interfaces = { ethernet: { eth0: { vif: { '20': {} } }, eth1: {} }, wireguard: { wg0v1: {} } }
    expect(interfacesUnder('eth0v10v4', interfaces)).toEqual(['eth0v10v4', 'eth0'])
    // Older versions of VyOS name it without the family.
    expect(interfacesUnder('eth0v10', interfaces)).toEqual(['eth0v10', 'eth0'])
    expect(interfacesUnder('eth0.20v10v6', interfaces)).toEqual(['eth0.20v10v6', 'eth0', 'eth0.20'])
    // Not a VRRP interface: there is no interface below, or the name is that of a configured one.
    expect(interfacesUnder('eth9v10v4', interfaces)).toEqual(['eth9v10v4'])
    expect(interfacesUnder('wg0v1', interfaces)).toEqual(['wg0v1'])
    expect(isConfiguredInterface('eth0v10v4', interfaces)).toBe(true)
    expect(isConfiguredInterface('eth9v10v4', interfaces)).toBe(false)
    expect(isConfiguredInterface('pod-web', interfaces)).toBe(false)
  })

  it('follows tunnels, MACsec, pseudo-Ethernet and virtual cables', () => {
    const interfaces = {
      macsec: { macsec0: { 'source-interface': 'eth1.100.200' } },
      vxlan: { vxlan0: { 'source-interface': 'macsec0' } },
      'pseudo-ethernet': { peth0: { 'source-interface': 'eth2' } },
      'virtual-ethernet': { veth0: { 'peer-name': 'veth1' }, veth1: { 'peer-name': 'veth0' } },
    }
    expect(interfacesUnder('vxlan0', interfaces)).toEqual(['vxlan0', 'macsec0', 'eth1.100.200', 'eth1.100', 'eth1'])
    expect(interfacesUnder('peth0.5', interfaces)).toEqual(['peth0.5', 'peth0', 'eth2'])
    expect(interfacesUnder('veth0', interfaces)).toEqual(['veth0', 'veth1'])
  })

  it('ends when interfaces contain each other', () => {
    const loop = { bridge: { br0: { member: { interface: { 'br0.5': {} } } } } }
    expect(interfacesUnder('br0', loop)).toEqual(['br0', 'br0.5'])
  })
})

describe('parseVrfs', () => {
  it('parses name and table, sorted by name', () => {
    const vrf = { name: { blue: { table: '200' }, red: { table: '100' } } }
    expect(parseVrfs(vrf)).toEqual([
      { name: 'blue', table: '200' },
      { name: 'red', table: '100' },
    ])
  })

  it('returns an empty array when there is no vrf config at all', () => {
    expect(parseVrfs(undefined)).toEqual([])
  })
})

describe('parseInterfaceNames', () => {
  it('lists interfaces of all types and their VLANs', () => {
    const interfaces = {
      ethernet: { eth0: { vif: { '10': {} }, 'vif-s': { '100': { 'vif-c': { '200': {} } } } } },
      wireguard: { wg0: {} },
    }
    expect(parseInterfaceNames(interfaces)).toEqual([
      { name: 'eth0', path: ['interfaces', 'ethernet', 'eth0'] },
      { name: 'eth0.10', path: ['interfaces', 'ethernet', 'eth0', 'vif', '10'] },
      { name: 'eth0.100', path: ['interfaces', 'ethernet', 'eth0', 'vif-s', '100'] },
      { name: 'eth0.100.200', path: ['interfaces', 'ethernet', 'eth0', 'vif-s', '100', 'vif-c', '200'] },
      { name: 'wg0', path: ['interfaces', 'wireguard', 'wg0'] },
    ])
  })

  it('returns nothing without interfaces', () => {
    expect(parseInterfaceNames(undefined)).toEqual([])
  })
})

describe('defaultRouteInterfaces', () => {
  it('finds those with DHCP or PPPoE, unless they bring no route', () => {
    const interfaces = {
      ethernet: {
        eth0: { address: 'dhcp', vif: { '7': { address: ['dhcp', '192.0.2.1/24'] }, '8': { address: 'dhcp', disable: {} } } },
        eth1: { address: 'dhcp', 'dhcp-options': { 'no-default-route': {} } },
        eth2: { address: ['192.0.2.1/24', 'dhcpv6'] },
      },
      pppoe: { pppoe0: { 'source-interface': 'eth1' }, pppoe1: { 'no-default-route': {} }, pppoe2: { disable: {} } },
    }
    expect(defaultRouteInterfaces(interfaces)).toEqual(['eth0', 'eth0.7', 'pppoe0'])
    expect(defaultRouteInterfaces(undefined)).toEqual([])
  })
})

describe('path builders', () => {
  it('interfacePath and vlanPath', () => {
    expect(interfacePath('bonding', 'bond0')).toEqual(['interfaces', 'bonding', 'bond0'])
    expect(vlanPath('ethernet', { parent: 'eth1', id: '20', type: 'vif' })).toEqual(['interfaces', 'ethernet', 'eth1', 'vif', '20'])
  })

  it('vrfPath', () => {
    expect(vrfPath('red', 'table')).toEqual(['vrf', 'name', 'red', 'table'])
  })
})

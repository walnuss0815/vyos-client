import { describe, expect, it } from 'vitest'
import { dhcpScopeWarnings } from './dhcpScope'

const server = (subnet: string, more: object = {}) => ({
  'shared-network-name': { LAN: { subnet: { [subnet]: {} } } },
  ...more,
})
const listen = (...names: string[]) => ({ 'listen-interface': names })
const at = (address: string | string[], vrf?: string) => ({ address, ...(vrf && { vrf }) })
const NET = '192.0.2.0/24'
const OWN = '192.0.2.1/24'

describe('two places with the same address', () => {
  // VyOS then uses the first interface with the address, whoever has the server.
  it('needs the interfaces, also if only one place has a server', () => {
    const interfaces = { ethernet: { eth1: at(OWN, 'red'), eth2: { vif: { '5': at(['dhcp', OWN], 'blue') } } } }
    expect(dhcpScopeWarnings('red', { red: server(NET) }, interfaces)).toEqual([
      expect.stringMatching(/^eth2\.5 in VRF blue has the address 192\.0\.2\.1 too, .*Choose the right interfaces/),
    ])
    const servers = { red: server(NET, listen('eth1')), blue: server(NET, listen('eth2.5')) }
    expect(dhcpScopeWarnings('red', servers, interfaces)).toEqual([])
    expect(dhcpScopeWarnings('blue', servers, interfaces)).toEqual([])
  })

  it('cannot serve the router itself and a VRF', () => {
    const interfaces = { ethernet: { eth1: at(OWN, 'red'), eth2: at(OWN), eth3: at('198.51.100.1/24') } }
    const red = server(NET, listen('eth1'))
    const warnings = (router: object) => dhcpScopeWarnings('red', { '': router, red }, interfaces)
    expect(warnings(server(NET))).toEqual([expect.stringMatching(/^The DHCP server of the router itself also answers at 192\.0\.2\.1, on eth2\./)])
    expect(warnings(server(NET, listen('eth2')))).toHaveLength(1)
    expect(warnings(server(NET, { 'listen-address': '192.0.2.1' }))).toHaveLength(1)
    expect(warnings(server(NET, listen('eth3')))).toEqual([])
    expect(warnings(server(NET, { disable: {} }))).toEqual([])
    expect(dhcpScopeWarnings('', { '': server(NET), red }, interfaces)).toEqual([
      expect.stringMatching(/^The DHCP server of VRF red also answers at 192\.0\.2\.1, on eth1\./),
    ])
  })
})

it('leaves out disabled interfaces, and VLANs of one', () => {
  const warnings = (blue: object) =>
    dhcpScopeWarnings('red', { red: server(NET) }, { ethernet: { eth1: at(OWN, 'red'), eth2: blue } })
  expect(warnings(at(OWN, 'blue'))).toHaveLength(1)
  expect(warnings({ ...at(OWN, 'blue'), disable: {} })).toEqual([])
  expect(warnings({ vif: { '5': at(OWN, 'blue') } })).toHaveLength(1)
  expect(warnings({ disable: {}, vif: { '5': at(OWN, 'blue') } })).toEqual([])
})

it('names chosen interfaces that are not in the VRF', () => {
  const interfaces = { ethernet: { eth1: at(OWN, 'red'), eth2: at(OWN, 'blue'), eth3: {} } }
  expect(dhcpScopeWarnings('red', { red: server(NET, listen('eth1', 'eth2', 'eth3', 'eth9')) }, interfaces)).toEqual([
    'eth2 is in VRF blue, so this server gives out no addresses there.',
    'eth3 is in no VRF, so this server gives out no addresses there.',
  ])
})

it('needs an interface in the VRF, which VyOS does not check', () => {
  const warnings = (own: object) =>
    dhcpScopeWarnings('red', { red: server(NET) }, { ethernet: { eth1: { vrf: 'red', ...own }, eth2: at(OWN) } })
  expect(warnings({})).toEqual([
    'Only eth2 in no VRF has an address in these networks. This server needs an interface in VRF red with one.',
  ])
  // Its address isn't known.
  expect(warnings({ address: 'dhcp' })).toEqual([])
  // VyOS rejects this one itself.
  expect(dhcpScopeWarnings('red', { red: server(NET) }, {})).toEqual([])
})

it('is silent without VRFs, and for servers that are off, paused or only for relays', () => {
  const interfaces = { ethernet: { eth1: at(OWN), eth2: at(OWN, 'red') } }
  expect(dhcpScopeWarnings('', { '': server(NET) }, { ethernet: { eth1: at(OWN) } })).toEqual([])
  expect(dhcpScopeWarnings('', {}, interfaces)).toEqual([])
  expect(dhcpScopeWarnings('', { '': server(NET, { disable: {} }) }, interfaces)).toEqual([])
  expect(dhcpScopeWarnings('', { '': server(NET, { 'listen-address': '192.0.2.1' }) }, interfaces)).toEqual([])
  expect(dhcpScopeWarnings('', { '': server(NET) }, undefined)).toEqual([])
})

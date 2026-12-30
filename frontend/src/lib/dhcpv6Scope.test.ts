import { expect, it } from 'vitest'
import { dhcpv6ScopeWarnings } from './dhcpv6Scope'

const NET = '2001:db8::/64'
const network = (more: object = {}, subnet: object = {}) => ({ LAN: { subnet: { [NET]: subnet }, ...more } })
const server = (networks: object, ...listen: string[]) => ({
  'shared-network-name': networks,
  ...(listen.length > 0 && { 'listen-interface': listen }),
})
const INTERFACES = {
  ethernet: { eth1: { address: ['192.0.2.1/24', '2001:db8::1/64'], vrf: 'red' }, eth2: { address: '2001:db8::1/64' }, eth3: { vrf: 'blue' } },
}
const red = (config: object, servers: object = {}) => dhcpv6ScopeWarnings('red', { '': undefined, ...servers, red: config }, INTERFACES)

it('needs the interface of a network that is on one', () => {
  expect(red(server(network()))).toEqual([
    'Devices in the network LAN get no addresses, because it has no interface. Choose eth1 on its page.',
  ])
  expect(red(server(network({ interface: 'eth1' })))).toEqual([])
  expect(red(server(network({}, { interface: 'eth1' })))).toEqual([])
  // Only a relay can ask for this one.
  expect(red(server({ FAR: { subnet: { '2001:db8:9::/64': {} } } }))).toEqual([])
  expect(red(server(network({ disable: {} })))).toEqual([])
  expect(dhcpv6ScopeWarnings('', { '': server(network()) }, INTERFACES)).toEqual([expect.stringContaining('Choose eth2')])
})

it('has no problem with an address that exists twice', () => {
  const servers = { '': server(network({ interface: 'eth2' }), 'eth2') }
  expect(red(server(network({ interface: 'eth1' }), 'eth1'), servers)).toEqual([])
})

it('names interfaces outside of the VRF, and those that the server does not listen on', () => {
  expect(red(server(network({ interface: 'eth3' })))).toEqual([
    'eth3 is in VRF blue, but this server of VRF red gives out addresses there.',
  ])
  expect(red(server(network({ interface: 'eth1' }), 'eth2'))).toEqual([
    'eth2 is in no VRF, but this server of VRF red gives out addresses there.',
    'eth1 of the network LAN is not one of the listen interfaces, so devices there get no answer.',
  ])
})

it('needs listen interfaces if there are several servers', () => {
  const own = network({ interface: 'eth1' })
  const router = network({ interface: 'eth2' })
  expect(red(server(own), { '': server(router, 'eth2') })).toEqual([expect.stringMatching(/^This server also answers/)])
  expect(red(server(own, 'eth1'), { '': server(router) })).toEqual([
    expect.stringMatching(/^The DHCPv6 server of the router itself also answers devices here/),
  ])
  expect(red(server(own), { '': { ...server(router), disable: {} } })).toEqual([])
})

it('says that the routes to delegated prefixes miss in a VRF', () => {
  const delegating = network({ interface: 'eth1' }, { 'prefix-delegation': { prefix: { '2001:db8:1::': {} } } })
  const reserved = network({ interface: 'eth1' }, { 'static-mapping': { a: { 'ipv6-prefix': '2001:db8:1::/56' } } })
  for (const networks of [delegating, reserved]) {
    expect(red(server(networks))).toEqual([expect.stringMatching(/routes to delegated prefixes outside of the VRF/)])
  }
  expect(red({ ...server(delegating), 'disable-route-autoinstall': {} })).toEqual([])
  const own = network({ interface: 'eth2' }, { 'prefix-delegation': { prefix: { '2001:db8:1::': {} } } })
  expect(dhcpv6ScopeWarnings('', { '': server(own) }, INTERFACES)).toEqual([])
})

it('is silent for a server that is off or paused', () => {
  expect(dhcpv6ScopeWarnings('red', {}, INTERFACES)).toEqual([])
  expect(red({ ...server(network()), disable: {} })).toEqual([])
})

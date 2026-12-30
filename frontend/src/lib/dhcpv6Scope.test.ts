import { expect, it } from 'vitest'
import { dhcpv6NetworkProblems, dhcpv6ScopeWarnings } from './dhcpv6Scope'
import { parseDhcpv6Networks } from './serviceDhcpv6ServerForm'

const NET = '2001:db8::/64'
const network = (more: object = {}, subnet: object = {}) => ({ LAN: { subnet: { [NET]: { range: { 1: {} }, ...subnet } }, ...more } })
const server = (networks: object, ...listen: string[]) => ({
  'shared-network-name': networks,
  ...(listen.length > 0 && { 'listen-interface': listen }),
})
const INTERFACES = {
  ethernet: { eth1: { address: ['192.0.2.1/24', '2001:db8::1/64'], vrf: 'red' }, eth2: { address: '2001:db8::1/64' }, eth3: { vrf: 'blue' } },
}
const red = (config: object, servers: object = {}, routes: string[] = []) =>
  dhcpv6ScopeWarnings('red', { '': undefined, ...servers, red: config }, INTERFACES, routes)

it('needs the interface of a network that is on one', () => {
  expect(red(server(network()))).toEqual([
    'The network LAN has no interface, so devices directly on eth1 get no addresses from it. Choose eth1 on its page.',
  ])
  expect(red(server(network({ interface: 'eth1' })))).toEqual([])
  expect(red(server(network({}, { interface: 'eth1' })))).toEqual([])
  // The next ones work today: a relay asks for the first, and nobody for the second.
  expect(red(server({ FAR: { subnet: { '2001:db8:9::/64': { range: { 1: {} } } } } }))).toEqual([])
  expect(red(server({ TRANSIT: { subnet: { [NET]: {} } } }))).toEqual([])
  expect(red(server(network({ disable: {} })))).toEqual([])
  expect(dhcpv6ScopeWarnings('', { '': server(network()) }, INTERFACES)).toEqual([expect.stringContaining('Choose eth2')])
})

it('needs a network for each interface, because Kea only accepts one', () => {
  const interfaces = { ethernet: { eth1: { address: '2001:db8:1::1/64' }, eth2: { address: '2001:db8:2::1/64' } } }
  const range = { range: { 1: {} } }
  const lan = (own: string, first: object = {}, second: object = {}) => ({
    LAN: { ...(own && { interface: own }), subnet: { '2001:db8:1::/64': { ...range, ...first }, '2001:db8:2::/64': { ...range, ...second } } },
  })
  const warnings = (networks: object, ethernet: object = interfaces.ethernet) => dhcpv6ScopeWarnings('', { '': server(networks) }, { ethernet })
  expect(warnings(lan(''))).toEqual([
    'The network LAN has no interface, so devices directly on eth1 and eth2 get no addresses from it. Each interface needs a network of its own, with the interface chosen on its page.',
  ])
  const missed = 'The interface of the network LAN is eth1, so devices directly on eth2 get no addresses from it. Each interface needs a network of its own.'
  expect(warnings(lan('eth1'))).toEqual([missed])
  expect(warnings(lan('', { interface: 'eth1' }))).toEqual([missed])
  // Both subnets on the same interface.
  expect(warnings(lan('eth1'), { eth1: { address: ['2001:db8:1::1/64', '2001:db8:2::1/64'] } })).toEqual([])
  expect(warnings(lan('eth1'), { ...interfaces.ethernet, eth2: { address: '2001:db8:2::1/64', disable: {} } })).toEqual([])

  const problems = (networks: object) => dhcpv6NetworkProblems(parseDhcpv6Networks(server(networks)))
  expect(problems(lan('eth1', {}, { interface: 'eth2' }))).toEqual([expect.stringMatching(/^The network LAN has several interfaces: eth1, eth2\./)])
  expect(problems(lan('eth1', { interface: 'eth1' }))).toEqual([])
  expect(problems({ LAN: { ...lan('eth1', {}, { interface: 'eth2' }).LAN, disable: {} } })).toEqual([])
})

it('names all interfaces to choose from if one is enough', () => {
  const warnings = (ethernet: object, ...subnets: string[]) =>
    dhcpv6ScopeWarnings(
      '',
      { '': server({ LAN: { subnet: Object.fromEntries(subnets.map((subnet) => [subnet, { range: { 1: {} } }])) } }) },
      { ethernet, dummy: { dum0: { address: '2001:db8:1::53/128' } } },
    )
  const [first, second] = ['2001:db8:1::/64', '2001:db8:2::/64']
  const eth1 = { address: '2001:db8:1::1/64' }
  // The dummy interface has no devices of the subnet.
  expect(warnings({ eth1 }, first)).toEqual([
    'The network LAN has no interface, so devices directly on eth1 get no addresses from it. Choose eth1 on its page.',
  ])
  expect(warnings({ eth1, eth2: { address: '2001:db8:1::2/64' } }, first)).toEqual([expect.stringContaining('Choose eth1 or eth2 on its page.')])
  expect(warnings({}, first)).toEqual([expect.stringContaining('Choose dum0 on its page.')])
  const both = { address: ['2001:db8:1::3/64', '2001:db8:2::3/64'] }
  expect(warnings({ eth1, eth2: both }, first, second)).toEqual([expect.stringContaining('Choose eth2 on its page.')])
  expect(warnings({ eth1, eth2: { address: '2001:db8:2::1/64' } }, first, second)).toEqual([
    expect.stringContaining('Each interface needs a network of its own'),
  ])
  // Nobody is directly on the second subnet: it is for a relay.
  expect(warnings({ eth1 }, first, second)).toEqual([expect.stringContaining('Choose eth1 on its page.')])
})

it('has no problem with an address that exists twice', () => {
  const servers = { '': server(network({ interface: 'eth2' }), 'eth2') }
  expect(red(server(network({ interface: 'eth1' }), 'eth1'), servers)).toEqual([])
})

it('names interfaces of another server, and those that this one does not listen on', () => {
  const outside = server({ B: { interface: 'eth3', subnet: { '2001:db8:3::/64': {} } } }, 'eth3')
  // On purpose, one server can serve several VRFs.
  expect(red(outside)).toEqual([])
  expect(red(outside, { blue: server({}, 'eth3') })).toEqual([
    'eth3 is in VRF blue, where the DHCPv6 server of VRF blue runs. This server gives out addresses there too.',
  ])
  expect(red(server(network({ interface: 'eth1' }), 'eth2'))).toEqual([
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
  const delegating = network({ interface: 'eth1' }, { 'prefix-delegation': { prefix: { '2001:db8:1::': { 'prefix-length': '48' } } } })
  const reserved = network({ interface: 'eth1' }, { 'static-mapping': { a: { 'ipv6-prefix': '2001:db8:1::/56' } } })
  for (const networks of [delegating, reserved]) {
    expect(red(server(networks))).toEqual([expect.stringMatching(/routes to delegated prefixes outside of the VRF/)])
  }
  expect(red({ ...server(delegating), 'disable-route-autoinstall': {} })).toEqual([])
  expect(red(server(reserved), {}, ['2001:db8:1::/56'])).toEqual([])
  expect(red(server(reserved), {}, ['2001:db8:1::/48'])).toEqual([])
  expect(red(server(delegating), {}, ['2001:db8:1:100::/56'])).toEqual([])
  expect(red(server(delegating), {}, ['::/0', '2001:db8:7::/48'])).toHaveLength(1)
  const own = network({ interface: 'eth2' }, { 'prefix-delegation': { prefix: { '2001:db8:1::': {} } } })
  expect(dhcpv6ScopeWarnings('', { '': server(own) }, INTERFACES)).toEqual([])
})

it('is silent for a server that is off or paused', () => {
  expect(dhcpv6ScopeWarnings('red', {}, INTERFACES)).toEqual([])
  expect(red({ ...server(network()), disable: {} })).toEqual([])
})

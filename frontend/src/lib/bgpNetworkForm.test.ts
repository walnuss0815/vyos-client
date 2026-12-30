import { describe, expect, it } from 'vitest'
import { ROUTER_PROTOCOLS } from './bgpForm'
import {
  aggregateKindError,
  bgpAggregateToOps,
  bgpLeakingsToOps,
  bgpNetworkPath,
  bgpNetworksToOps,
  blankBgpNetwork,
  kindsIn,
  leakingConflict,
  parseBgpAggregates,
  parseBgpLeakings,
  parseBgpNetworks,
  routeTargetError,
  siteOfOriginError,
  type BgpNetworkKind,
} from './bgpNetworkForm'
import { applyOp, get } from './queuedRows'

const VRF = ['vrf', 'name', 'blue', 'protocols']

const LEAKING = {
  import: { vrf: ['default', 'red'], vpn: {} },
  export: { vpn: {} },
  'route-map': { vrf: { import: 'A' }, vpn: { import: 'B', export: 'C' } },
  rd: { vpn: { export: '64512:1' } },
  'route-target': { vpn: { both: '64512:1', import: '64512:2 64512:3', export: '64512:4' } },
  label: { vpn: { export: 'auto', 'allocation-mode': { 'per-nexthop': {} } } },
  nexthop: { vpn: { export: '192.0.2.1' } },
  sid: { vpn: { export: 'auto' } },
}
const FAMILIES = {
  'ipv4-unicast': {
    network: { '198.51.100.0/24': { 'route-map': 'A', backdoor: {} }, '203.0.113.0/24': {} },
    'aggregate-address': { '198.51.0.0/16': { 'route-map': 'A', 'summary-only': {}, 'as-set': {} } },
    ...LEAKING,
  },
  'ipv6-unicast': {
    network: { '2001:db8::/32': { 'route-map': 'A', 'path-limit': '3' } },
    'aggregate-address': { '2001:db8::/32': {} },
    ...LEAKING,
  },
  'ipv4-labeled-unicast': {
    network: { '198.51.100.0/24': { 'route-map': 'A', backdoor: {} } },
    'aggregate-address': { '198.51.0.0/16': { 'summary-only': {} } },
  },
  'ipv6-labeled-unicast': { network: { '2001:db8::/32': { 'route-map': 'A' } }, 'aggregate-address': { '2001:db8::/32': {} } },
  'ipv4-vpn': { network: { '198.51.100.0/24': { rd: '64512:1', label: '100' } } },
  'ipv6-vpn': { network: { '2001:db8::/32': { rd: '64512:1', label: '0' } } },
  'ipv4-multicast': {
    network: { '198.51.100.0/24': { backdoor: {} } },
    'aggregate-address': { '198.51.0.0/16': { 'as-set': {} } },
  },
  'ipv6-multicast': { network: { '2001:db8::/32': { 'path-limit': '3' } } },
}
const BGP = { 'address-family': FAMILIES, srv6: { locator: 'MAIN' }, sid: { vpn: { 'per-vrf': { export: 'auto' } } } }
const protocols = { bgp: BGP }
const networks = parseBgpNetworks(protocols)
const aggregates = parseBgpAggregates(protocols)
const leakings = parseBgpLeakings(protocols)

describe.each([[ROUTER_PROTOCOLS], [VRF]])('at %j', (root) => {
  it('reads and queues every option', () => {
    const ops = [
      ...networks.flatMap((network) => bgpNetworksToOps(root, undefined, network.kind, [network.prefix], network)),
      ...aggregates.flatMap((aggregate) => bgpAggregateToOps(root, undefined, aggregate)),
      ...bgpLeakingsToOps(root, parseBgpLeakings(undefined), leakings),
    ]
    const tree = ops.reduce(applyOp, undefined)
    expect(get(tree, [...root, 'bgp'])).toEqual(BGP)

    expect(networks.flatMap((network) => bgpNetworksToOps(root, network, network.kind, [network.prefix], network))).toEqual([])
    expect(aggregates.flatMap((aggregate) => bgpAggregateToOps(root, aggregate, aggregate))).toEqual([])
    expect(bgpLeakingsToOps(root, leakings, leakings)).toEqual([])
  })

  it('leaves no empty nodes of VRFs and VPNs', () => {
    const left = bgpLeakingsToOps(root, leakings, parseBgpLeakings(undefined))
    expect(left).toHaveLength(18)
    expect(left).toContainEqual({ op: 'delete', path: [...root, 'bgp', 'address-family', 'ipv4-unicast', 'sid'] })
  })
})

it('adds networks of both families with the options that each has', () => {
  const options = { ...blankBgpNetwork(), backdoor: true, pathLimit: '3', rd: '64512:1' }
  const [ipv4, ipv6] = ['198.51.100.0/24', '2001:db8::/32']
  const add = (kind: BgpNetworkKind) => bgpNetworksToOps(VRF, undefined, kind, [ipv4, ipv6], options)
  const path = (kind: BgpNetworkKind, prefix: string) => bgpNetworkPath(VRF, { kind, prefix })
  expect(add('unicast')).toEqual([
    { op: 'set', path: [...path('unicast', ipv4), 'backdoor'] },
    { op: 'set', path: [...path('unicast', ipv6), 'path-limit'], value: '3' },
  ])
  expect(add('labeled-unicast')).toEqual([
    { op: 'set', path: [...path('labeled-unicast', ipv4), 'backdoor'] },
    { op: 'set', path: path('labeled-unicast', ipv6) },
  ])
  expect(add('vpn')).toEqual([
    { op: 'set', path: [...path('vpn', ipv4), 'rd'], value: '64512:1' },
    { op: 'set', path: [...path('vpn', ipv6), 'rd'], value: '64512:1' },
  ])
})

it('offers only what VyOS accepts', () => {
  expect(kindsIn(VRF)).toEqual(['unicast', 'multicast'])
  expect(kindsIn(ROUTER_PROTOCOLS)).toHaveLength(4)
  expect(aggregateKindError('multicast', '2001:db8::/32')).toBeDefined()
  expect(aggregateKindError('multicast', '198.51.0.0/16')).toBeUndefined()
})

it('knows what VyOS rejects together', () => {
  const blank = parseBgpLeakings(undefined).ipv4
  expect(leakingConflict(blank)).toBeUndefined()
  expect(leakingConflict({ ...blank, importVrfs: ['red'], importVrfRouteMap: 'A' })).toBeUndefined()
  expect(leakingConflict({ ...blank, importVpn: true, routeDistinguisher: '64512:1' })).toBeUndefined()
  expect(leakingConflict({ ...blank, importVrfs: ['red'], routeDistinguisher: '64512:1' })).toMatch(/not possible/i)
  expect(leakingConflict({ ...blank, importVrfRouteMap: 'A', exportVpn: true })).toMatch(/not possible/i)
})

it('checks route targets', () => {
  for (const value of ['', '64512:1', '192.0.2.1:5', '64512:1 64512:2']) expect(routeTargetError(value)).toBeUndefined()
  for (const value of ['64512', 'a:1', '1.2:3', '1.2.3.256:4', '64512:1  64512:2']) expect(routeTargetError(value)).toMatch(/^Enter a value/)
  expect(routeTargetError('64512:1 64512:2', false)).toMatch(/^Enter a value/)
})

it('checks the numbers of a site of origin', () => {
  for (const value of ['', '65535:4294967295', '192.0.2.1:65535', '0:0']) expect(siteOfOriginError(value)).toBeUndefined()
  for (const value of ['1.2:3', '65536:1', '65535:4294967296', '192.0.2.1:65536', '64512:1 64512:2']) {
    expect(siteOfOriginError(value)).toMatch(/enter/i)
  }
})

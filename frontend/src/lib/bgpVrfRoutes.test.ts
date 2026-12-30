import { describe, expect, it } from 'vitest'
import { ROUTER_PROTOCOLS } from './bgpForm'
import { parseBgpLeakings } from './bgpNetworkForm'
import {
  importedError,
  importError,
  importersOf,
  lostImports,
  missingForImport,
  parseBgpByVrf,
  routesAdvice,
  staticRouteVrfs,
} from './bgpVrfRoutes'

const bgp = (ipv4: object, more: object = {}) => ({ bgp: { 'address-family': { 'ipv4-unicast': ipv4 }, ...more } })
const connected = { redistribute: { connected: {} } }

function vrfs(protocols: unknown, others: Record<string, unknown>) {
  const name = Object.fromEntries(Object.entries(others).map(([vrf, node]) => [vrf, { table: '100', protocols: node }]))
  return parseBgpByVrf(protocols, { name })
}

const texts = (...args: Parameters<typeof missingForImport>) => missingForImport(...args).map(({ text }) => text)

describe('routes between VRFs', () => {
  it('finds who takes over routes, which keeps the BGP of a VRF', () => {
    const bgps = vrfs(bgp({ import: { vrf: 'red' } }), { red: bgp({}), blue: bgp({ import: { vrf: ['default', 'red'] } }), none: {} })
    expect(Object.keys(bgps)).toEqual(['default', 'blue', 'red'])
    expect(importersOf(bgps, 'red')).toEqual(['default', 'blue'])
    expect(importersOf(bgps, 'blue')).toEqual([])
  })

  it('knows that VyOS allows no VPN on the other side', () => {
    const bgps = vrfs(bgp({ import: { vrf: 'red' } }), {
      red: bgp({}),
      customer: bgp({ rd: { vpn: { export: '64512:1' } } }),
    })
    expect(importError(bgps, 'ipv4', ['red'])).toBeUndefined()
    expect(importError(bgps, 'ipv4', ['red', 'customer'])).toMatch(/^VRF customer exchanges routes with VPNs/)
    expect(importError(bgps, 'ipv6', ['customer'])).toBeUndefined()
    expect(importedError(bgps, 'ipv4', 'red')).toMatch(/^The router itself takes over/)
    expect(importedError(bgps, 'ipv4', 'default')).toBeUndefined()
  })

  it('says what is missing until devices reach each other', () => {
    const both = vrfs(bgp({ ...connected, import: { vrf: 'red' } }), { red: bgp({ ...connected, import: { vrf: 'default' } }) })
    expect(texts(both, 'red', 'ipv4', ['default'])).toEqual([])
    expect(texts(both, 'default', 'ipv4', ['red'])).toEqual([])

    const half = vrfs(bgp({ network: { '198.51.100.0/24': {} } }), { red: bgp({}), blue: {} })
    expect(missingForImport(half, 'red', 'ipv4', ['blue'])).toEqual([
      { text: 'VRF blue has no BGP yet. Switch it on there.', to: '/protocols/bgp/networks?vrf=blue' },
    ])
    expect(texts(half, 'red', 'ipv4', ['default'])).toEqual([
      expect.stringMatching(/networks of the router itself don't work in a VRF/),
      expect.stringMatching(/^The router itself doesn't take over IPv4 routes from here/),
    ])
    expect(texts(half, 'default', 'ipv4', ['red'])).toEqual([
      'VRF red has no IPv4 routes in BGP yet. Add "connected" to its redistribution.',
      expect.stringMatching(/^VRF red doesn't take over/),
    ])
  })

  it('expects routes from neighbors too', () => {
    const bgps = vrfs(undefined, { red: bgp({ import: { vrf: 'blue' } }, { neighbor: { '192.0.2.2': {} } }), blue: bgp({}) })
    expect(texts(bgps, 'blue', 'ipv4', ['red'])).toEqual([])
  })
})

describe('lost routes', () => {
  it('of a VRF can lead to this app if the router takes them over or the API is there', () => {
    const red = ['vrf', 'name', 'red', 'protocols']
    const access = ' If you need them to reach this app, use Safe apply.'
    const separate = vrfs(bgp({}), { red: bgp({}), blue: bgp({ import: { vrf: 'red' } }) })
    expect(routesAdvice(red, separate, ['blue', ''])).toBe(' in VRF red.')
    expect(routesAdvice(red, separate, ['red'])).toBe(` in VRF red.${access}`)
    expect(routesAdvice(red, separate, 'all')).toBe(` in VRF red.${access}`)
    expect(routesAdvice(red, vrfs(bgp({ import: { vrf: 'red' } }), { red: bgp({}) }), [])).toBe(` in VRF red.${access}`)
    expect(routesAdvice(ROUTER_PROTOCOLS, separate, [])).toBe(`.${access}`)
  })

  it('of a VRF are also used by static routes of the router', () => {
    const route = { '10.0.0.0/8': { 'next-hop': { '192.0.2.1': { vrf: 'red' }, '192.0.2.2': {} } } }
    const route6 = { '2001:db8::/32': { interface: { eth1: { vrf: 'blue' } } } }
    expect(staticRouteVrfs({ static: { route, route6 } })).toEqual(['red', 'blue'])
    expect(staticRouteVrfs(undefined)).toEqual([])
  })

  it('are those of each import that goes', () => {
    const before = parseBgpLeakings(bgp({ import: { vrf: ['red', 'default'], vpn: {} } }))
    expect(lostImports(before, before)).toEqual([])
    expect(lostImports(before, parseBgpLeakings(bgp({ import: { vrf: 'red' } })))).toEqual([
      'IPv4 routes from the router itself',
      'IPv4 routes from VPNs',
    ])
    expect(lostImports(parseBgpLeakings(undefined), before)).toEqual([])
  })
})

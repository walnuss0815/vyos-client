import { describe, expect, it } from 'vitest'
import { blankDiscard, blankRoutePath, blankStaticRoute, parseStaticRoutes, staticRouteToOps } from './staticRouteForm'

const PATH = ['protocols', 'static', 'route', '192.0.2.0/24']
const ROUTE = {
  'next-hop': { '10.0.0.10': {}, '10.0.0.9': { distance: '10', disable: {}, bfd: {} } },
  interface: { wg0: { distance: '20' } },
  'dhcp-interface': 'eth0',
  blackhole: { distance: '250', tag: '7' },
}
const path = (via: string, options = {}) => ({ ...blankRoutePath(), via, ...options })
const parse = (route: unknown) => parseStaticRoutes({ static: { route: { '192.0.2.0/24': route } } }, 'ipv4')[0]

describe('parseStaticRoutes', () => {
  it('reads all kinds of paths', () => {
    expect(parse(ROUTE)).toEqual({
      destination: '192.0.2.0/24',
      description: '',
      nextHops: [path('10.0.0.9', { distance: '10', disabled: true, bfd: true }), path('10.0.0.10')],
      interfaces: [path('wg0', { distance: '20' })],
      dhcpInterfaces: ['eth0'],
      blackhole: { active: true, distance: '250', tag: '7', disabled: false },
      reject: blankDiscard(),
    })
    expect(parse({ reject: { disable: {} } }).reject).toMatchObject({ active: true, disabled: true })
  })

  it('sorts numerically and keeps the families apart', () => {
    const protocols = { static: { route: { '10.10.0.0/16': {}, '10.9.0.0/16': {} }, route6: { '::/0': {} } } }
    expect(parseStaticRoutes(protocols, 'ipv4').map((r) => r.destination)).toEqual(['10.9.0.0/16', '10.10.0.0/16'])
    expect(parseStaticRoutes(protocols, 'ipv6').map((r) => r.destination)).toEqual(['::/0'])
    expect(parseStaticRoutes(null, 'ipv4')).toEqual([])
  })
})

describe('staticRouteToOps', () => {
  it('adds a route with several paths, also without options', () => {
    const after = {
      ...blankStaticRoute(),
      nextHops: [
        path(' 10.0.0.1 '), path('10.0.0.2', { distance: '5', disabled: true }),
      ],
      dhcpInterfaces: ['eth0'],
    }
    expect(staticRouteToOps(['protocols'], 'ipv4', '192.0.2.0/24', undefined, after)).toEqual([
      { op: 'set', path: [...PATH, 'next-hop', '10.0.0.1'] },
      { op: 'set', path: [...PATH, 'next-hop', '10.0.0.2', 'distance'], value: '5' },
      { op: 'set', path: [...PATH, 'next-hop', '10.0.0.2', 'disable'] },
      { op: 'set', path: [...PATH, 'dhcp-interface'], value: 'eth0', additive: true },
    ])
  })

  it('changes only what is different', () => {
    const before = parse(ROUTE)
    expect(staticRouteToOps(['protocols'], 'ipv4', '192.0.2.0/24', before, before)).toEqual([])
    const after = {
      ...before,
      nextHops: [path('10.0.0.9', { distance: '30', bfd: true })],
      blackhole: { ...before.blackhole, tag: '' },
    }
    expect(staticRouteToOps(['protocols'], 'ipv4', '192.0.2.0/24', before, after)).toEqual([
      { op: 'delete', path: [...PATH, 'next-hop', '10.0.0.10'] },
      { op: 'set', path: [...PATH, 'next-hop', '10.0.0.9', 'distance'], value: '30' },
      { op: 'delete', path: [...PATH, 'next-hop', '10.0.0.9', 'disable'] },
      { op: 'delete', path: [...PATH, 'blackhole', 'tag'] },
    ])
  })

  it('sets the options of a next hop and removes BFD as a whole', () => {
    const before = parse({ 'next-hop': { '10.0.0.9': {} } })
    const watched = path('10.0.0.9', {
      interface: 'eth1',
      vrf: 'blue',
      segments: '2001:db8::1',
      bfd: true,
      bfdProfile: 'fast',
      bfdMultiHop: true,
      bfdSource: '10.0.0.1',
    })
    const base = [...PATH, 'next-hop', '10.0.0.9']
    const after = { ...before, description: 'Office', nextHops: [watched] }
    expect(staticRouteToOps(['protocols'], 'ipv4', '192.0.2.0/24', before, after)).toEqual([
      { op: 'set', path: [...base, 'vrf'], value: 'blue' },
      { op: 'set', path: [...base, 'segments'], value: '2001:db8::1' },
      { op: 'set', path: [...base, 'interface'], value: 'eth1' },
      { op: 'set', path: [...base, 'bfd'] },
      { op: 'set', path: [...base, 'bfd', 'profile'], value: 'fast' },
      { op: 'set', path: [...base, 'bfd', 'multi-hop'] },
      { op: 'set', path: [...base, 'bfd', 'multi-hop', 'source-address'], value: '10.0.0.1' },
      { op: 'set', path: [...PATH, 'description'], value: 'Office' },
    ])
    const only = (changed: object) =>
      staticRouteToOps(['protocols'], 'ipv4', '192.0.2.0/24', after, { ...after, nextHops: [{ ...watched, ...changed }] })
    expect(only({ bfd: false })).toEqual([{ op: 'delete', path: [...base, 'bfd'] }])
    expect(only({ bfdMultiHop: false })).toEqual([{ op: 'delete', path: [...base, 'bfd', 'multi-hop'] }])
  })

  it('switches between blackhole and reject', () => {
    const before = parse(ROUTE)
    const after = { ...before, blackhole: { ...before.reject }, reject: { ...blankDiscard(), active: true, tag: '7' } }
    expect(staticRouteToOps(['protocols'], 'ipv4', '192.0.2.0/24', before, after)).toEqual([
      { op: 'delete', path: [...PATH, 'blackhole'] },
      { op: 'set', path: [...PATH, 'reject'] },
      { op: 'set', path: [...PATH, 'reject', 'tag'], value: '7' },
    ])
  })
})

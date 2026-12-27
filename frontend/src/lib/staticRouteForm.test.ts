import { describe, expect, it } from 'vitest'
import { blankStaticRoute, parseStaticRoutes, staticRouteToOps } from './staticRouteForm'

const PATH = ['protocols', 'static', 'route', '192.0.2.0/24']
const ROUTE = {
  'next-hop': { '10.0.0.10': {}, '10.0.0.9': { distance: '10', disable: {}, bfd: {} } },
  interface: { wg0: { distance: '20' } },
  'dhcp-interface': 'eth0',
  blackhole: { distance: '250', tag: '7' },
}
const parse = (route: unknown) => parseStaticRoutes({ static: { route: { '192.0.2.0/24': route } } }, 'ipv4')[0]

describe('parseStaticRoutes', () => {
  it('reads all kinds of paths', () => {
    expect(parse(ROUTE)).toEqual({
      destination: '192.0.2.0/24',
      nextHops: [
        { via: '10.0.0.9', distance: '10', disabled: true },
        { via: '10.0.0.10', distance: '', disabled: false },
      ],
      interfaces: [{ via: 'wg0', distance: '20', disabled: false }],
      dhcpInterfaces: ['eth0'],
      blackhole: { active: true, distance: '250', tag: '7' },
      reject: { active: false, distance: '', tag: '' },
      disabledDiscards: [],
    })
    expect(parse({ reject: { disable: {} } }).disabledDiscards).toEqual(['reject'])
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
        { via: ' 10.0.0.1 ', distance: '', disabled: false },
        { via: '10.0.0.2', distance: '5', disabled: true },
      ],
      dhcpInterfaces: ['eth0'],
    }
    expect(staticRouteToOps('ipv4', '192.0.2.0/24', undefined, after)).toEqual([
      { op: 'set', path: [...PATH, 'next-hop', '10.0.0.1'] },
      { op: 'set', path: [...PATH, 'next-hop', '10.0.0.2', 'distance'], value: '5' },
      { op: 'set', path: [...PATH, 'next-hop', '10.0.0.2', 'disable'] },
      { op: 'set', path: [...PATH, 'dhcp-interface'], value: 'eth0', additive: true },
    ])
  })

  it('changes only what is different', () => {
    const before = parse(ROUTE)
    expect(staticRouteToOps('ipv4', '192.0.2.0/24', before, before)).toEqual([])
    const after = {
      ...before,
      nextHops: [{ via: '10.0.0.9', distance: '30', disabled: false }],
      blackhole: { active: true, distance: '250', tag: '' },
    }
    expect(staticRouteToOps('ipv4', '192.0.2.0/24', before, after)).toEqual([
      { op: 'delete', path: [...PATH, 'next-hop', '10.0.0.10'] },
      { op: 'set', path: [...PATH, 'next-hop', '10.0.0.9', 'distance'], value: '30' },
      { op: 'delete', path: [...PATH, 'next-hop', '10.0.0.9', 'disable'] },
      { op: 'delete', path: [...PATH, 'blackhole', 'tag'] },
    ])
  })

  it('switches between blackhole and reject', () => {
    const before = parse(ROUTE)
    const after = { ...before, blackhole: { ...before.reject }, reject: { active: true, distance: '', tag: '7' } }
    expect(staticRouteToOps('ipv4', '192.0.2.0/24', before, after)).toEqual([
      { op: 'delete', path: [...PATH, 'blackhole'] },
      { op: 'set', path: [...PATH, 'reject'] },
      { op: 'set', path: [...PATH, 'reject', 'tag'], value: '7' },
    ])
  })
})

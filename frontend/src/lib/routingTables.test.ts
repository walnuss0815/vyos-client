import { describe, expect, it } from 'vitest'
import { parseRoutingTables, tableLabel, tableState, tableToOps } from './routingTables'
import { blankRoutePath, blankStaticRoute, parseStaticRoutes, staticRouteToOps } from './staticRouteForm'

const PROTOCOLS = {
  static: {
    route: { '0.0.0.0/0': {} },
    table: {
      '100': { description: 'VPN', route: { '0.0.0.0/0': { interface: { wg0: {} } } } },
      '20': { route6: { '::/0': { blackhole: {} } } },
    },
  },
}
const PATH = ['protocols', 'static', 'table', '100']
const stateOf = (route: object) => tableState(parseStaticRoutes({ static: { table: { '1': { route } } } }, 'ipv4', '1'))

describe('routing tables', () => {
  it('reads the tables and their routes', () => {
    const tables = parseRoutingTables(PROTOCOLS)
    expect(tables).toEqual([
      { number: '20', description: '' },
      { number: '100', description: 'VPN' },
    ])
    expect(tableLabel('100', tables)).toBe('100 (VPN)')
    expect(tableLabel('7', tables)).toBe('7')
    expect(parseStaticRoutes(PROTOCOLS, 'ipv4', '100')).toMatchObject([{ destination: '0.0.0.0/0', interfaces: [{ via: 'wg0' }] }])
    expect(parseStaticRoutes(PROTOCOLS, 'ipv6', '100')).toEqual([])
  })

  it('writes tables and routes', () => {
    expect(tableToOps('100', undefined, '')).toEqual([{ op: 'set', path: PATH }])
    expect(tableToOps('100', undefined, 'VPN')).toEqual([{ op: 'set', path: [...PATH, 'description'], value: 'VPN' }])
    expect(tableToOps('100', 'VPN', '')).toEqual([{ op: 'delete', path: [...PATH, 'description'] }])
    const route = { ...blankStaticRoute(), interfaces: [{ ...blankRoutePath(), via: 'wg0' }] }
    expect(staticRouteToOps(['protocols'], 'ipv6', '::/0', undefined, route, '100')).toEqual([
      { op: 'set', path: [...PATH, 'route6', '::/0', 'interface', 'wg0'] },
    ])
  })

  it('knows when traffic falls back to the normal route', () => {
    expect(stateOf({})).toBe('empty')
    expect(stateOf({ '0.0.0.0/0': { 'next-hop': { '192.0.2.1': { disable: {} } } } })).toBe('empty')
    expect(stateOf({ '10.0.0.0/8': { interface: { wg0: {} } } })).toBe('partial')
    expect(stateOf({ '0.0.0.0/0': { 'dhcp-interface': 'eth0' } })).toBe('fallback')
    expect(stateOf({ '0.0.0.0/0': { interface: { wg0: {} }, blackhole: { distance: '254' } } })).toBe('complete')
    expect(stateOf({ '0.0.0.0/0': { interface: { wg0: {} }, blackhole: { disable: {} } } })).toBe('fallback')
  })
})

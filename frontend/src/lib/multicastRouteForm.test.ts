import { expect, it } from 'vitest'
import { blankMulticastRoute, multicastRouteToOps, parseMulticastRoutes } from './multicastRouteForm'

const [route] = parseMulticastRoutes({
  static: {
    mroute: {
      '10.20.0.0/16': { 'next-hop': { '192.0.2.1': {} }, interface: { wg0: { distance: '10', disable: {} } } },
    },
  },
})
const path = (...rest: string[]) => ['protocols', 'static', 'mroute', '10.20.0.0/16', ...rest]

it('reads routes and queues only changes', () => {
  expect(route.ways).toEqual([
    { via: '192.0.2.1', distance: '', disabled: false },
    { via: 'wg0', distance: '10', disabled: true },
  ])
  expect(multicastRouteToOps(route, route)).toEqual([])
  expect(parseMulticastRoutes({ static: {} })).toEqual([])
  expect(multicastRouteToOps(route, { ...route, ways: [{ ...route.ways[1], distance: '' }] })).toEqual([
    { op: 'delete', path: path('next-hop', '192.0.2.1') },
    { op: 'delete', path: path('interface', 'wg0', 'distance') },
  ])
})

it('tells routers and interfaces apart', () => {
  const way = blankMulticastRoute().ways[0]
  const added = { name: '10.20.0.0/16', ways: [{ ...way, via: ' 192.0.2.1 ' }, { ...way, via: 'eth1', distance: '5' }] }
  expect(multicastRouteToOps(undefined, blankMulticastRoute())).toEqual([])
  expect(multicastRouteToOps(undefined, added)).toEqual([
    { op: 'set', path: path('next-hop', '192.0.2.1') },
    { op: 'set', path: path('interface', 'eth1', 'distance'), value: '5' },
  ])
})

import { expect, it } from 'vitest'
import { BLANK_DHCP_OPTIONS, bootFileError, dhcpRouteOps, losesDefaultRoute, timeOffsetError } from './dhcpOptions'

const route = (network: string, router = '192.0.2.2') => ({ network, router })

it('queues each route on its own', () => {
  const before = [route('10.0.0.0/8'), route('10.99.0.0/16')]
  expect(dhcpRouteOps(['x'], before, [route('10.0.0.0/8', '192.0.2.3'), route(' 10.1.0.0/16 ')])).toEqual([
    { op: 'delete', path: ['x', 'option', 'static-route', '10.99.0.0/16'] },
    { op: 'set', path: ['x', 'option', 'static-route', '10.0.0.0/8', 'next-hop'], value: '192.0.2.3' },
    { op: 'set', path: ['x', 'option', 'static-route', '10.1.0.0/16', 'next-hop'], value: '192.0.2.2' },
  ])
})

it.each([
  [[], '', false],
  [['10.0.0.0/8'], '', true],
  [['10.0.0.0/8'], '192.0.2.1', false],
  [['10.0.0.0/8', '0.0.0.0/0'], '', false],
])('tells whether devices with the routes %j and the router "%s" lose their default route: %s', (routes, defaultRouter, expected) => {
  const options = { ...BLANK_DHCP_OPTIONS, defaultRouter, routes: routes.map((network) => route(network)) }
  expect(losesDefaultRoute(options)).toBe(expected)
})

it('checks boot files and offsets', () => {
  expect(['', 'pxe/undionly.kpxe', 'my file'].map(bootFileError)).toEqual([undefined, undefined, undefined])
  expect(['größe', "it's", 'a'.repeat(254)].every(bootFileError)).toBe(true)
  expect(['', '0', '-3600', ' 7200 '].map(timeOffsetError)).toEqual(Array(4).fill(undefined))
  expect(['1h', '--1', '1.5'].every(timeOffsetError)).toBe(true)
})

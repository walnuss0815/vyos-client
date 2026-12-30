import { expect, it } from 'vitest'
import { carriesClient, clientRouteAfter } from './accessRoutes'

it('knows which routes lead to the own device', () => {
  const access = { client: '10.20.0.7', clientRoute: '10.20.0.0/16' }
  expect(carriesClient('10.20.0.0/16', access)).toBe(true)
  // It would take over.
  expect(carriesClient('10.20.0.0/24', access)).toBe(true)
  // The more specific one is in use.
  expect(carriesClient('10.0.0.0/8', access)).toBe(false)
  expect(carriesClient('10.0.0.0/8', { ...access, clientRoute: '' })).toBe(true)
  expect(carriesClient('10.21.0.0/16', access)).toBe(false)
  expect(carriesClient('0.0.0.0/0', { client: '10.20.0.7', clientRoute: '0.0.0.0/0' })).toBe(false)
  expect(carriesClient('2001:db8::/32', { client: '2001:db8::7', clientRoute: '2001:db8::/32' })).toBe(true)
  expect(carriesClient('2001:db8::/32', access)).toBe(false)
  expect(carriesClient('10.20.0.0/16', { client: '', clientRoute: '' })).toBe(false)
  expect(carriesClient('10.2', access)).toBe(false)
})

it('knows which route leads to the own device after the commit', () => {
  const access = { client: '10.20.0.7', clientRoute: '10.20.0.0/16' }
  const route = (destination: string, queued?: 'deleted') => ({ destination, queued })
  const others = [route('0.0.0.0/0'), route('10.0.0.0/8'), route('10.20.0.0/24'), route('10.21.0.0/16')]
  expect(clientRouteAfter(access, [...others, route('10.20.0.0/16')])).toBe('10.20.0.0/16')
  // From a routing protocol.
  expect(clientRouteAfter(access, others)).toBe('10.20.0.0/16')
  expect(clientRouteAfter(access, [...others, route('10.20.0.0/16', 'deleted')])).toBe('10.0.0.0/8')
  // Such as a static route behind a failover route.
  expect(clientRouteAfter(access, [route('10.20.0.0/16', 'deleted'), route('10.20.0.0/16')])).toBe('10.20.0.0/16')
  expect(clientRouteAfter(access, [route('10.20.0.0/16', 'deleted')])).toBe('')
  expect(clientRouteAfter({ ...access, clientRoute: '' }, others)).toBe('10.20.0.0/24')
  expect(clientRouteAfter({ client: '', clientRoute: '' }, others)).toBe('')
})

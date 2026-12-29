import { expect, it } from 'vitest'
import { parseRouteMapRule } from './routeMapForm'
import { describeChanges, describeMatch, describeNext } from './routeMapSummary'

const rule = (options: object, number = '10') => ({ ...parseRouteMapRule({ action: 'permit', ...options }), number })

it('puts every condition into words', () => {
  expect(describeMatch(rule({}))).toBe('all routes')
  expect(
    describeMatch(
      rule({
        match: {
          ip: { address: { 'access-list': '10', 'prefix-len': '24' }, nexthop: { type: 'blackhole' } },
          peer: '0.0.0.0',
          rpki: 'invalid',
          evpn: { 'default-route': {} },
          probability: '5',
        },
      }),
    ),
  ).toBe(
    'access list 10, length /24, next hop is a blackhole, neighbor none (own routes), RPKI invalid, EVPN default route, other conditions: probability',
  )
})

it('puts every change into words', () => {
  expect(describeChanges(rule({}))).toBe('none')
  expect(
    describeChanges(
      rule({
        set: {
          'metric-type': 'type-1',
          'ip-next-hop': 'peer-address',
          extcommunity: { bandwidth: '100', 'bandwidth-non-transitive': {}, rt: ['1:1', '1:2'] },
          aggregator: { as: '64512', ip: '192.0.2.1' },
          future: {},
        },
      }),
    ),
  ).toBe(
    'OSPF metric type 1, next hop is the neighbor, route target 1:1 1:2, bandwidth 100 Mbit/s only for the own AS, aggregator AS 64512 192.0.2.1, other changes: future',
  )
})

it('leaves out no option', () => {
  // The names of the options stand for their values.
  const values = Object.entries(rule({})).map(([key, value]) => [
    key,
    Array.isArray(value) ? [key] : typeof value === 'boolean' ? true : key,
  ])
  const all = Object.fromEntries(values) as ReturnType<typeof rule>
  const text = `${describeMatch(all)}, ${describeChanges(all)}`
  const isFlag = (key: string) => rule({})[key as keyof typeof all] === false
  const others = ['action', 'description', 'call', 'goto', 'next', 'continueWith', 'number']
  const missing = Object.keys(all).filter((key) => !others.includes(key) && !isFlag(key) && !text.includes(key))
  expect(missing).toEqual([])
  for (const key of Object.keys(all).filter((key) => isFlag(key) && !['next', 'matchCommunityExactly', 'setBandwidthNonTransitive'].includes(key))) {
    const only = { ...rule({}), [key]: true }
    expect([key, describeMatch(only), describeChanges(only)]).not.toEqual([key, 'all routes', 'none'])
  }
})

it('says which rule really follows', () => {
  const rules = [rule({}), rule({}, '20'), { ...rule({}, '30'), queued: 'deleted' }, rule({}, '40')]
  const next = (options: object, number?: string) => describeNext(rule(options, number), rules)
  expect(next({})).toBe('route is accepted')
  expect(next({ action: 'deny' })).toBe('route is dropped')
  expect(next({ 'on-match': { next: {} } })).toBe('go on with rule 20')
  expect(next({ 'on-match': { next: {} } }, '20')).toBe('go on with rule 40')
  expect(next({ 'on-match': { next: {} } }, '40')).toBe('route is accepted')
  expect(next({ 'on-match': { goto: '15' }, call: 'X' })).toBe('check route map X, then go on with rule 20')
  expect(next({ continue: '50' })).toBe('route is accepted')
})

import { describe, expect, it } from 'vitest'
import { child } from './configTree'
import { applyOp } from './queuedRows'
import {
  asPathError,
  bandwidthError,
  blankRouteMapRule,
  communityError,
  distinguisherError,
  extendedCommunityError,
  jumpOf,
  largeCommunityValueError,
  metricError,
  nextHop6Error,
  parseRouteMapRule,
  routeMapRuleToOps,
  routeMapRuleWarnings,
} from './routeMapForm'

const PLACE = { list: 'M', number: '10' }
const PATH = ['policy', 'route-map', 'M', 'rule', '10']
const RULE = {
  action: 'permit',
  description: 'all',
  call: 'OTHER',
  'on-match': { goto: '20', next: {} },
  match: {
    'as-path': 'ASPL',
    community: { 'community-list': 'CL', 'exact-match': {} },
    ip: { address: { 'prefix-list': 'PL4' } },
    ipv6: { address: { 'prefix-list': 'PL6' } },
    protocol: 'bgp',
    metric: '100',
    'local-preference': '200',
    tag: '5',
  },
  set: {
    metric: '+10',
    'local-preference': '150',
    'as-path': { prepend: '64512 64512', exclude: 'all' },
    community: { add: ['no-export', '64512:1'], replace: '64512:2', none: {}, delete: 'CL' },
    origin: 'igp',
    tag: '7',
    weight: '100',
  },
}

describe('parseRouteMapRule', () => {
  it('reads all options', () => {
    expect(parseRouteMapRule(RULE)).toEqual({
      ...blankRouteMapRule(),
      action: 'permit',
      description: 'all',
      call: 'OTHER',
      goto: '20',
      next: true,
      matchPrefixList: 'PL4',
      matchPrefixList6: 'PL6',
      matchAsPath: 'ASPL',
      matchCommunity: 'CL',
      matchCommunityExactly: true,
      matchProtocol: 'bgp',
      matchMetric: '100',
      matchLocalPreference: '200',
      matchTag: '5',
      setMetric: '+10',
      setLocalPreference: '150',
      setWeight: '100',
      setOrigin: 'igp',
      setTag: '7',
      setAsPathPrepend: '64512 64512',
      setAsPathExclude: 'all',
      addCommunities: ['no-export', '64512:1'],
      replaceCommunities: ['64512:2'],
      removeCommunities: true,
      removeCommunityList: 'CL',
      otherMatch: [],
      otherSet: [],
    })
  })

  it('names options that the form does not know', () => {
    const others = (rule: unknown) => {
      const { otherMatch, otherSet } = parseRouteMapRule(rule)
      return [otherMatch, otherSet]
    }
    expect(others({ match: { probability: '5', ip: { future: { address: '192.0.2.1' } } } })).toEqual([
      ['probability', 'ip future address'],
      [],
    ])
    expect(others({ match: { peer: '192.0.2.1' }, set: { 'sr-te': { color: '1' } } })).toEqual([[], ['sr-te color']])
    // What is left after the last value in them was deleted.
    expect(others({ match: { community: {} }, set: {} })).toEqual([[], []])
  })
})

/** The rare options, all at once. */
const RARE = {
  action: 'permit',
  continue: '50',
  match: {
    origin: 'igp',
    ip: {
      address: { 'access-list': '10', 'prefix-len': '24' },
      nexthop: { address: '192.0.2.1', 'access-list': '10', 'prefix-list': 'PL4', 'prefix-len': '24', type: 'blackhole' },
      'route-source': { 'access-list': '10', 'prefix-list': 'PL4' },
    },
    ipv6: {
      address: { 'access-list': 'A6', 'prefix-len': '64' },
      nexthop: { address: '2001:db8::1', 'access-list': 'A6', 'prefix-list': 'PL6', type: 'blackhole' },
    },
    peer: '192.0.2.1',
    'source-peer': 'PEERS',
    interface: 'eth0',
    'source-vrf': 'red',
    'large-community': { 'large-community-list': 'LC' },
    extcommunity: 'EC',
    rpki: 'valid',
    'rpki-extcommunity': 'invalid',
    evpn: { 'route-type': '5', vni: '100', rd: '64512:100', 'default-route': {} },
  },
  set: {
    'metric-type': 'type-1',
    'ip-next-hop': 'peer-address',
    'ipv6-next-hop': { global: '2001:db8::2', local: 'fe80::2', 'peer-address': {}, 'prefer-global': {} },
    src: '192.0.2.2',
    distance: '20',
    table: '100',
    'as-path': { 'prepend-last-as': '3' },
    'originator-id': '192.0.2.3',
    aggregator: { as: '64512', ip: '192.0.2.4' },
    'atomic-aggregate': {},
    'large-community': { add: ['1:1:1', '1:1:2'], replace: ['1:1:3'], none: {}, delete: 'LC' },
    extcommunity: { rt: ['1:1'], soo: ['1:2'], bandwidth: '100', 'bandwidth-non-transitive': {}, none: {} },
    evpn: { gateway: { ipv4: '192.0.2.5', ipv6: '2001:db8::5' } },
    'l3vpn-nexthop': { encapsulation: { gre: {} } },
  },
}

it('reads and writes the rare options without a loss', () => {
  const values = parseRouteMapRule(RARE)
  expect([values.otherMatch, values.otherSet]).toEqual([[], []])
  expect(routeMapRuleToOps(PLACE, values, values)).toEqual([])
  const written = routeMapRuleToOps(PLACE, undefined, values).reduce(applyOp, undefined)
  const rule = PATH.reduce(child, written)
  expect(parseRouteMapRule(rule)).toEqual(values)
  expect(rule).toMatchObject({ match: RARE.match, continue: '50' })
})

describe('routeMapRuleToOps', () => {
  const before = parseRouteMapRule(RULE)

  it('queues nothing without a change', () => {
    expect(routeMapRuleToOps(PLACE, before, before)).toEqual([])
  })

  it('adds a rule', () => {
    const values = { ...blankRouteMapRule(), action: 'permit', matchProtocol: 'connected', removeCommunities: true }
    expect(routeMapRuleToOps(PLACE, undefined, values)).toEqual([
      { op: 'set', path: [...PATH, 'action'], value: 'permit' },
      { op: 'set', path: [...PATH, 'match', 'protocol'], value: 'connected' },
      { op: 'set', path: [...PATH, 'set', 'community', 'none'] },
    ])
  })

  it('removes the old communities when they change', () => {
    const values = { ...before, addCommunities: ['64512:3', '64512:1'], replaceCommunities: ['64512:4'] }
    expect(routeMapRuleToOps(PLACE, before, values)).toEqual([
      { op: 'set', path: [...PATH, 'set', 'community', 'add'], value: '64512:3', additive: true },
      { op: 'delete', path: [...PATH, 'set', 'community', 'add'], value: 'no-export' },
      { op: 'set', path: [...PATH, 'set', 'community', 'replace'], value: '64512:4', additive: true },
      { op: 'delete', path: [...PATH, 'set', 'community', 'replace'], value: '64512:2' },
    ])
  })

  it('deletes the whole on-match, because VyOS rejects an empty one for deny', () => {
    expect(routeMapRuleToOps(PLACE, before, { ...before, action: 'deny', goto: '', next: false })).toEqual([
      { op: 'set', path: [...PATH, 'action'], value: 'deny' },
      { op: 'delete', path: [...PATH, 'on-match'] },
    ])
  })
})

describe('checks', () => {
  it.each(['no-export', 'local-as', '64512:100', '0:65535'])('accepts the community %s', (value) => {
    expect(communityError(value)).toBeUndefined()
  })
  it.each(['local-AS', 'internet', '70000:1', '64512', '1:2:3'])('rejects the community %s', (value) => {
    expect(communityError(value)).toMatch(/two numbers/)
  })

  it.each(['', '100', '+10', '-10', 'rtt', '+rtt'])('accepts the metric "%s"', (value) => {
    expect(metricError(value)).toBeUndefined()
  })
  it.each(['abc', '+', '1.5'])('rejects the metric "%s"', (value) => {
    expect(metricError(value)).toMatch(/enter a number/i)
  })

  it('checks AS paths', () => {
    expect(asPathError('64512 64512')).toBeUndefined()
    expect(asPathError('')).toBeUndefined()
    expect(asPathError('64512,64513')).toMatch(/spaces/)
    expect(asPathError('0')).toMatch(/AS numbers/)
  })

  it('rejects a change of the metric by 0 like VyOS', () => {
    expect(metricError('+0')).toMatch(/other than 0/)
    expect(metricError('0')).toBeUndefined()
  })

  it.each([
    [largeCommunityValueError, ['64512:1:100', '4294967295:0:0'], ['64512:1', '4294967296:1:1', 'a:b:c', '1::1']],
    [
      extendedCommunityError,
      ['64512:100', '64512:4294967295', '192.0.2.1:65535', '1:1 1:2'],
      ['65536:1', '192.0.2.1:65536', '64512', '1:2:3', 'rt:1', '192.0.2:1'],
    ],
    [bandwidthError, ['1', '25600', 'cumulative', 'num-multipaths'], ['0', '25601', 'fast']],
    [distinguisherError, ['', '64512:100', '192.0.2.1:100'], ['64512', 'a:1', '1:b', '1:2:3']],
  ])('checks other values', (check, valid, invalid) => {
    expect(valid.map((value) => check(value))).toEqual(valid.map(() => undefined))
    expect(invalid.filter((value) => check(value) === undefined)).toEqual([])
  })
})

describe('jumpOf', () => {
  const jump = (rule: object) => jumpOf(parseRouteMapRule(rule))
  it('knows which way to continue wins', () => {
    expect(jump({})).toBeUndefined()
    expect(jump({ continue: '30' })).toEqual({ rule: '30' })
    expect(jump({ 'on-match': { next: {} } })).toEqual({ next: true })
    expect(jump({ continue: '30', 'on-match': { next: {}, goto: '40' } })).toEqual({ rule: '40' })
  })
})

describe('routeMapRuleWarnings', () => {
  const warnings = (rule: object) =>
    routeMapRuleWarnings(parseRouteMapRule({ action: 'permit', ...rule }), (node) => (node === 'access-list' ? ['10'] : []))

  it('has none for a normal rule', () => {
    expect(warnings({ match: { ip: { address: { 'access-list': '10' } } }, set: { metric: '5' } })).toEqual([])
  })

  it.each([
    [{ match: { ip: { address: { 'prefix-len': '24' } }, ipv6: { nexthop: { type: 'blackhole' } } } }, /never matches\. Use two/],
    [{ match: { ip: { address: { 'access-list': '11' } } } }, /no access list 11, so the rule never matches/],
    [{ match: { 'as-path': 'X' } }, /no AS path list X/],
    [{ call: 'X' }, /no route map X, so it is ignored/],
    [{ action: 'deny', set: { metric: '5' } }, /no effect/],
    [{ set: { aggregator: { as: '64512' } } }, /both an AS number and an address/],
    [{ 'on-match': { next: {}, goto: '30' } }, /only one way/i],
  ])('explains %j', (rule, expected) => {
    expect(warnings(rule)).toEqual([expect.stringMatching(expected)])
  })
})

it('takes global and link-local next hops in different fields, like VyOS', () => {
  for (const address of ['', '2001:db8::1', 'fd00::1']) expect(nextHop6Error(address, false)).toBeUndefined()
  for (const address of ['', 'fe80::1', 'febf::1']) expect(nextHop6Error(address, true)).toBeUndefined()
  expect(nextHop6Error('fe80::1', false)).toMatch(/Set link-local next hop/)
  for (const address of ['::', '::1', 'ff02::1']) expect(nextHop6Error(address, false)).toMatch(/global address/)
  expect(nextHop6Error('2001:db8::1', true)).toMatch(/fe80/)
  expect(nextHop6Error('192.0.2.1', false)).toBe('Enter an IPv6 address.')
})

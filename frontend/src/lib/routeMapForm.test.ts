import { describe, expect, it } from 'vitest'
import {
  asPathError,
  blankRouteMapRule,
  communityError,
  metricError,
  parseRouteMapRule,
  routeMapRuleToOps,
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
      otherMatch: false,
      otherSet: false,
    })
  })

  it('notices options that the form does not know', () => {
    const others = (rule: unknown) => {
      const { otherMatch, otherSet } = parseRouteMapRule(rule)
      return [otherMatch, otherSet]
    }
    expect(others({ match: { peer: '192.0.2.1' } })).toEqual([true, false])
    expect(others({ match: { ip: { nexthop: { address: '192.0.2.1' } } }, set: { 'atomic-aggregate': {} } })).toEqual([
      true,
      true,
    ])
    // What is left after the last value in them was deleted.
    expect(others({ match: { community: {} }, set: {} })).toEqual([false, false])
  })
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
})

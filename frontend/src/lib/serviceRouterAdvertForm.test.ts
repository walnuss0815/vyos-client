import { describe, expect, it } from 'vitest'
import {
  BLANK_ROUTER_ADVERT,
  blankRouterAdvertPrefix,
  blankRouterAdvertRoute,
  lifetimeError,
  nameServerLifetimeError,
  parseRouterAdverts,
  preferredLifetimeError,
  routerAdvertToOps,
} from './serviceRouterAdvertForm'

const PATH = ['service', 'router-advert', 'interface', 'eth1']
const NODE = {
  interface: {
    eth1: {
      'managed-flag': {},
      'name-server': '2001:db8::53',
      interval: { max: '300' },
      'auto-ignore': '2001:db8:9::/64',
      prefix: { '2001:db8::/64': { 'valid-lifetime': 'infinity', 'no-on-link-flag': {} } },
      route: { '2001:db8:1::/48': { 'route-preference': 'high' } },
    },
  },
}

it('reads the interfaces', () => {
  expect(parseRouterAdverts(undefined)).toEqual([])
  expect(parseRouterAdverts(NODE)).toEqual([
    {
      ...BLANK_ROUTER_ADVERT,
      ignoredPrefixes: ['2001:db8:9::/64'],
      name: 'eth1',
      managed: true,
      nameServers: ['2001:db8::53'],
      intervalMax: '300',
      prefixes: [{ ...blankRouterAdvertPrefix(), prefix: '2001:db8::/64', validLifetime: 'infinity', noOnLink: true }],
      routes: [{ ...blankRouterAdvertRoute(), prefix: '2001:db8:1::/48', preference: 'high' }],
    },
  ])
})

it('queues the differences, also in the lists', () => {
  const [before] = parseRouterAdverts(NODE)
  expect(routerAdvertToOps('eth1', before, before)).toEqual([])
  const after = {
    ...before,
    managed: false,
    noSendAdvert: true,
    prefixes: [{ ...before.prefixes[0], noOnLink: false }],
    routes: [{ ...blankRouterAdvertRoute(), prefix: '::/0' }],
  }
  expect(routerAdvertToOps('eth1', before, after)).toEqual([
    { op: 'delete', path: [...PATH, 'managed-flag'] },
    { op: 'set', path: [...PATH, 'no-send-advert'] },
    { op: 'delete', path: [...PATH, 'prefix', '2001:db8::/64', 'no-on-link-flag'] },
    { op: 'delete', path: [...PATH, 'route', '2001:db8:1::/48'] },
    { op: 'set', path: [...PATH, 'route', '::/0'] },
  ])
})

it('adds an interface without options', () => {
  expect(routerAdvertToOps('eth1', undefined, BLANK_ROUTER_ADVERT)).toEqual([{ op: 'set', path: PATH }])
})

describe('checks', () => {
  it('accepts seconds and infinity as a lifetime', () => {
    for (const value of ['', '0', '14400', 'infinity']) expect(lifetimeError(value)).toBeUndefined()
    for (const value of ['forever', '-1', '4294967296']) expect(lifetimeError(value)).toBeDefined()
  })

  it.each([
    ['', '', false],
    ['3600', '', true],
    ['3600', '3600', false],
    ['3600', 'infinity', true],
    ['infinity', 'infinity', false],
    ['', '2592001', true],
  ])('compares the lifetimes %j and %j with the defaults of VyOS', (validLifetime, preferredLifetime, isError) => {
    const prefix = { ...blankRouterAdvertPrefix(), validLifetime, preferredLifetime }
    expect(preferredLifetimeError(prefix) !== undefined).toBe(isError)
  })

  it.each([
    ['', '', false],
    ['0', '', false],
    ['300', '', true],
    ['300', '300', false],
    ['600', '', false],
  ])('compares the lifetime %j of name servers with the interval %j', (nameServerLifetime, intervalMax, isError) => {
    const values = { ...BLANK_ROUTER_ADVERT, nameServerLifetime, intervalMax }
    expect(nameServerLifetimeError(values) !== undefined).toBe(isError)
  })
})

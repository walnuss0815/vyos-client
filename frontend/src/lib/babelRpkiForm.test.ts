import { describe, expect, it } from 'vitest'
import {
  babelInterfaceToOps,
  babelSettingsToOps,
  blankBabelInterface,
  parseBabel,
  parseBabelInterfaces,
} from './babelForm'
import {
  blankRpkiCache,
  expiresTooEarly,
  freePreference,
  matchesRpki,
  parseRpki,
  parseRpkiCaches,
  rpkiCacheToOps,
  rpkiSettingsToOps,
} from './rpkiForm'

describe('Babel', () => {
  const PROTOCOLS = {
    babel: {
      parameters: { diversity: {}, 'diversity-factor': '128', 'resend-delay': '1000', 'smoothing-half-life': '0' },
      'distribute-list': {
        ipv4: { 'access-list': { in: '10' } },
        ipv6: { interface: { eth1: { 'prefix-list': { out: 'P6' } } } },
      },
      interface: {
        eth1: {
          type: 'auto',
          'split-horizon': 'default',
          'hello-interval': '1000',
          'update-interval': '4000',
          rxcost: '100',
          channel: '7',
          'enable-timestamps': {},
          'rtt-min': '5',
          'rtt-max': '50',
          'max-rtt-penalty': '0',
          'rtt-decay': '50',
        },
        eth2: {},
      },
    },
  }
  const saved = parseBabel(PROTOCOLS)
  const interfaces = parseBabelInterfaces(PROTOCOLS)

  it('queues nothing if nothing was changed', () => {
    expect(babelSettingsToOps(saved, structuredClone(saved))).toEqual([])
    for (const iface of interfaces) expect(babelInterfaceToOps(iface, { ...iface })).toEqual([])
  })

  it('sets and clears the settings', () => {
    const empty = parseBabel({ babel: {} })
    expect(babelSettingsToOps(empty, saved)).toContainEqual({
      op: 'set',
      path: ['protocols', 'babel', 'distribute-list', 'ipv6', 'interface', 'eth1', 'prefix-list', 'out'],
      value: 'P6',
    })
    expect(babelSettingsToOps(saved, empty)).toEqual([
      { op: 'delete', path: ['protocols', 'babel', 'parameters'] },
      { op: 'delete', path: ['protocols', 'babel', 'distribute-list', 'ipv4'] },
      { op: 'delete', path: ['protocols', 'babel', 'distribute-list', 'ipv6'] },
    ])
  })

  it('adds an interface without options', () => {
    expect(babelInterfaceToOps(undefined, { ...blankBabelInterface(), name: ' eth3 ' })).toEqual([
      { op: 'set', path: ['protocols', 'babel', 'interface', 'eth3'] },
    ])
  })
})

describe('RPKI', () => {
  const PROTOCOLS = {
    rpki: {
      'polling-period': '60',
      cache: {
        '192.0.2.4': { port: '323', preference: '1', 'source-address': '192.0.2.1' },
        'rtr.example.net': { port: '22', preference: '3', ssh: { username: 'rpki', key: 'cachekey' } },
        broken: { ssh: {} },
      },
    },
  }
  const base = ['vrf', 'name', 'red', 'protocols']
  const caches = parseRpkiCaches(PROTOCOLS)
  const ssh = caches.find(({ name }) => name === 'rtr.example.net')!

  it('queues nothing if nothing was changed', () => {
    const saved = parseRpki(PROTOCOLS)
    expect(rpkiSettingsToOps(base, saved, { ...saved })).toEqual([])
    for (const cache of caches) expect(rpkiCacheToOps(base, cache, { ...cache })).toEqual([])
  })

  it('changes a cache of a VRF', () => {
    const path = [...base, 'rpki', 'cache', 'rtr.example.net']
    expect(rpkiCacheToOps(base, ssh, { ...ssh, transport: '', port: '3323' })).toEqual([
      { op: 'set', path: [...path, 'port'], value: '3323' },
      { op: 'delete', path: [...path, 'ssh'] },
    ])
    expect(rpkiCacheToOps(base, undefined, { ...blankRpkiCache(), name: '192.0.2.9', port: '323', preference: '2' })).toEqual([
      { op: 'set', path: [...base, 'rpki', 'cache', '192.0.2.9', 'port'], value: '323' },
      { op: 'set', path: [...base, 'rpki', 'cache', '192.0.2.9', 'preference'], value: '2' },
    ])
  })

  it('suggests a preference that is free', () => {
    expect(freePreference(caches)).toBe('2')
    expect(freePreference([])).toBe('1')
  })

  it.each([
    ['', '', false],
    ['7201', '', true],
    ['', '600', false],
    ['86400', '600', true],
    ['600', '600', false],
  ])('compares a request every "%s" with data that is kept for "%s" seconds', (pollingPeriod, expireInterval, expected) => {
    expect(expiresTooEarly({ pollingPeriod, retryInterval: '', expireInterval })).toBe(expected)
  })

  it('knows whether a route map uses the state', () => {
    const policy = (match: object) => ({ 'route-map': { IN: { rule: { '10': { match }, '20': {} } } } })
    expect(matchesRpki(policy({ rpki: 'invalid' }))).toBe(true)
    expect(matchesRpki(policy({ peer: '192.0.2.1' }))).toBe(false)
    expect(matchesRpki(undefined)).toBe(false)
  })
})

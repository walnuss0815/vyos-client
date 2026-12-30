import { describe, expect, it } from 'vitest'
import {
  blankRipInterface,
  changesRipPassword,
  parseRip,
  parseRipInterfaces,
  ripInterfaceToOps,
  ripPasswordError,
  ripSettingsToOps,
  type RipVersion,
} from './ripForm'
import { blankInterfaceFilter } from './routeFilterForm'

const LISTS = { 'access-list': { in: '10', out: '20' }, 'prefix-list': { in: 'P', out: 'Q' } }
const PROTOCOLS = {
  rip: {
    version: '2',
    network: ['192.0.2.0/24', '198.51.100.0/24'],
    neighbor: '192.0.2.2',
    route: '203.0.113.0/24',
    'passive-interface': ['default', 'eth2'],
    'default-metric': '5',
    'default-distance': '130',
    'default-information': { originate: {} },
    'route-map': 'RM',
    timers: { update: '10', timeout: '60', 'garbage-collection': '40' },
    'network-distance': { '192.0.2.0/24': { distance: '140', 'access-list': '10' }, '10.0.0.0/8': {} },
    'distribute-list': { ...LISTS, interface: { eth1: LISTS, eth2: {} } },
    interface: {
      eth0: { authentication: {}, 'split-horizon': {} },
      eth1: {
        authentication: { md5: { '1': { password: '••••••••' }, '2': { password: '••••••••' } } },
        send: { version: '1' },
        receive: { version: '2' },
        'split-horizon': { 'poison-reverse': {} },
      },
      eth2: { authentication: { 'plaintext-password': '••••••••' }, 'split-horizon': { disable: {} } },
    },
  },
  ripng: { 'aggregate-address': '2001:db8::/32', 'default-information': {}, interface: { eth1: {} } },
}
const rip = (...path: string[]) => ['protocols', 'rip', ...path]

describe.each<RipVersion>(['rip', 'ripng'])('%s', (version) => {
  it('queues nothing if nothing was changed', () => {
    const saved = parseRip(PROTOCOLS, version)
    expect(ripSettingsToOps(version, saved, structuredClone(saved))).toEqual([])
    for (const iface of parseRipInterfaces(PROTOCOLS, version)) {
      expect(ripInterfaceToOps(version, iface, structuredClone(iface))).toEqual([])
    }
  })

  it('is off without its node, and on with an empty one', () => {
    expect(parseRip({}, version).enabled).toBe(false)
    expect(parseRip({ [version]: {} }, version).enabled).toBe(true)
  })
})

describe('settings', () => {
  const empty = parseRip({}, 'rip')

  it('sets and clears everything', () => {
    const full = parseRip(PROTOCOLS, 'rip')
    const set = ripSettingsToOps('rip', empty, full)
    expect(set).toContainEqual({ op: 'set', path: rip('passive-interface'), value: 'default', additive: true })
    expect(set).toContainEqual({ op: 'set', path: rip('default-information', 'originate') })
    expect(set).toContainEqual({ op: 'set', path: rip('network-distance', '192.0.2.0/24', 'access-list'), value: '10' })
    expect(set).toContainEqual({ op: 'set', path: rip('distribute-list', 'interface', 'eth1', 'prefix-list', 'in'), value: 'P' })
    expect(set).toContainEqual({ op: 'set', path: rip('distribute-list', 'interface', 'eth2') })
    const cleared = ripSettingsToOps('rip', full, empty)
    expect(cleared.every(({ op }) => op === 'delete')).toBe(true)
    // VyOS announces the default route as long as the node is there.
    expect(cleared).toContainEqual({ op: 'delete', path: rip('default-information') })
    expect(cleared).toContainEqual({ op: 'delete', path: rip('timers') })
    expect(cleared).toContainEqual({ op: 'delete', path: rip('distribute-list') })
  })

  it('knows that an empty node announces a default route too', () => {
    expect(parseRip(PROTOCOLS, 'ripng').defaultRoute).toBe(true)
  })

  it('changes single filters', () => {
    const before = parseRip(PROTOCOLS, 'rip')
    const filters = {
      ...before.filters,
      prefixIn: '',
      prefixOut: '',
      interfaces: [before.filters.interfaces[0], { ...blankInterfaceFilter(), interface: 'eth3', accessIn: '30' }],
    }
    expect(ripSettingsToOps('rip', before, { ...before, filters })).toEqual([
      { op: 'delete', path: rip('distribute-list', 'prefix-list') },
      { op: 'delete', path: rip('distribute-list', 'interface', 'eth2') },
      { op: 'set', path: rip('distribute-list', 'interface', 'eth3', 'access-list', 'in'), value: '30' },
    ])
  })
})

describe('interfaces', () => {
  const [, eth1, eth2] = parseRipInterfaces(PROTOCOLS, 'rip')
  const path = (...rest: string[]) => rip('interface', 'eth1', ...rest)

  it('never contain a password', () => {
    expect(JSON.stringify([eth1, eth2])).not.toContain('•')
    expect(eth2.hasPassword).toBe(true)
  })

  it('are created with a bare node, or with their options', () => {
    const name = 'eth1'
    expect(ripInterfaceToOps('rip', undefined, { ...blankRipInterface(), name })).toEqual([{ op: 'set', path: path() }])
    expect(
      ripInterfaceToOps('rip', undefined, {
        ...blankRipInterface(),
        name,
        splitHorizon: 'disable',
        authentication: 'plaintext-password',
        password: 'secret',
      }),
    ).toEqual([
      { op: 'set', path: path('split-horizon', 'disable') },
      { op: 'set', path: path('authentication', 'plaintext-password'), value: 'secret' },
    ])
  })

  it('change a key, and drop the old kind of authentication', () => {
    expect(ripInterfaceToOps('rip', eth1, { ...eth1, keys: [eth1.keys[0], { id: '2', key: 'new' }, { id: '3', key: 'x' }] })).toEqual([
      { op: 'set', path: path('authentication', 'md5', '2', 'password'), value: 'new' },
      { op: 'set', path: path('authentication', 'md5', '3', 'password'), value: 'x' },
    ])
    expect(ripInterfaceToOps('rip', eth1, { ...eth1, authentication: 'plaintext-password', password: 'x' })).toEqual([
      { op: 'delete', path: path('authentication') },
      { op: 'set', path: path('authentication', 'plaintext-password'), value: 'x' },
    ])
    expect(
      ripInterfaceToOps('rip', eth1, { ...eth1, authentication: '', splitHorizon: '', sendVersion: '', receiveVersion: '' }),
    ).toEqual([
      { op: 'delete', path: path('send') },
      { op: 'delete', path: path('receive') },
      { op: 'delete', path: path('split-horizon') },
      { op: 'delete', path: path('authentication') },
    ])
  })

  it('have passwords of up to 16 characters', () => {
    expect(ripPasswordError('a'.repeat(16))).toBeUndefined()
    expect(ripPasswordError(undefined)).toBeUndefined()
    expect(ripPasswordError('a'.repeat(17))).toBeDefined()
    for (const password of ['a b', "a'b", 'a"b']) expect(ripPasswordError(password)).toBeDefined()
  })

  it('know when the other routers have to change too', () => {
    const changes = (iface: typeof eth1, changed: Partial<typeof eth1>) => changesRipPassword(iface, { ...iface, ...changed })
    expect(changes(eth1, { splitHorizon: 'disable' })).toBe(false)
    expect(changes(eth1, { keys: [...eth1.keys, { id: '3', key: 'x' }] })).toBe(false)
    expect(changes(eth1, { keys: eth1.keys.slice(1) })).toBe(true)
    expect(changes(eth1, { keys: [{ id: '1', key: 'x' }, eth1.keys[1]] })).toBe(true)
    expect(changes(eth1, { authentication: '' })).toBe(true)
    expect(changes(eth2, {})).toBe(false)
    expect(changes(eth2, { password: 'x' })).toBe(true)
  })
})

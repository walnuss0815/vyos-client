import { describe, expect, it } from 'vitest'
import { bfdProfileUses } from './bfdForm'
import { interfaceUses } from './interfaceUses'
import {
  isisSettingsToOps,
  isSpfDelayIncomplete,
  parseIsis,
  segmentValueError,
  tiebreakerErrors,
  type IsisSettings,
} from './isisSettingsForm'
import { openfabricDomainToOps, parseOpenfabricDomains, parseOpenfabricInterfaces } from './openfabricForm'
import { policyUses } from './policyUses'

const BASE = ['vrf', 'name', 'red', 'protocols']
const path = (...rest: string[]) => [...BASE, 'isis', ...rest]
const parse = (isis: unknown) => parseIsis({ isis })
const toOps = (before: IsisSettings, changed: Partial<IsisSettings>) =>
  isisSettingsToOps(BASE, before, { ...before, ...changed })

const FULL = {
  net: '49.0001.1920.0000.2001.00',
  level: 'level-2',
  'advertise-high-metrics': {},
  'advertise-passive-only': {},
  'area-password': { 'plaintext-password': '••••••••' },
  'domain-password': { md5: '••••••••' },
  'default-information': {
    originate: { ipv4: { 'level-2': { always: {}, metric: '5', 'route-map': 'DEFAULT' } }, ipv6: { 'level-1': {} } },
  },
  distribute: { 'link-state': {} },
  'dynamic-hostname': {},
  'fast-reroute': {
    lfa: {
      local: {
        'load-sharing': { disable: { 'level-2': {} } },
        'priority-limit': { critical: { 'level-1': {} }, high: { 'level-2': {} } },
        tiebreaker: { downstream: { index: { '10': { 'level-1': {} } } }, 'node-protecting': { index: { '20': { 'level-1': {}, 'level-2': {} } } } },
      },
      remote: { 'prefix-list': { FAR: { 'level-1': {} } } },
    },
  },
  'ldp-sync': { holddown: '10' },
  'log-adjacency-changes': {},
  'lsp-gen-interval': '20',
  'lsp-mtu': '1400',
  'lsp-refresh-interval': '800',
  'max-lsp-lifetime': '1300',
  'metric-style': 'transition',
  'purge-originator': {},
  'segment-routing': {
    'maximum-label-depth': '8',
    'global-block': { 'low-label-value': '17000', 'high-label-value': '18000' },
    'local-block': { 'low-label-value': '19000', 'high-label-value': '19100' },
    prefix: { '192.0.2.1/32': { index: { value: '1', 'explicit-null': {} } }, '2001:db8::1/128': { absolute: { value: '17002', 'no-php-flag': {} } } },
    srv6: { locator: 'MAIN', interface: 'dum0', 'node-msd': { 'max-segs-left': '4', 'max-end-pop': '5', 'max-h-encaps': '6', 'max-end-d': '7' } },
  },
  'set-overload-bit': {},
  'spf-delay-ietf': { 'init-delay': '50', 'short-delay': '200', 'long-delay': '5000', holddown: '800', 'time-to-learn': '500' },
  'spf-interval': '5',
  topology: 'ipv6-unicast',
  'traffic-engineering': { enable: {}, address: '192.0.2.1', export: {} },
}

describe('isisSettingsToOps', () => {
  it('leaves settings with every option as they are, and loses nothing', () => {
    const before = parse(FULL)
    expect(JSON.stringify(before)).not.toContain('•')
    expect(toOps(before, {})).toEqual([])
    expect(isisSettingsToOps(BASE, before, structuredClone(before))).toEqual([])
    const added = isisSettingsToOps(BASE, parse({}), {
      ...before,
      areaPassword: { ...before.areaPassword, password: 'one' },
      domainPassword: { ...before.domainPassword, password: 'two' },
    })
    // Rebuilds the configuration from the operations.
    const tree: Record<string, unknown> = {}
    for (const { op, path, value } of added) {
      expect(op).toBe('set')
      const keys = path.slice(5)
      const last = keys.pop()!
      const parent = keys.reduce<Record<string, unknown>>((node, key) => (node[key] ??= {}) as Record<string, unknown>, tree)
      parent[last] = value ?? parent[last] ?? {}
    }
    expect(tree).toEqual({ ...FULL, 'area-password': { 'plaintext-password': 'one' }, 'domain-password': { md5: 'two' } })
  })

  it('leaves odd but valid settings as they are', () => {
    for (const isis of [
      {},
      { 'segment-routing': { srv6: {} }, 'ldp-sync': {}, 'traffic-engineering': {}, distribute: {} },
      { 'default-information': { originate: { ipv4: {} } } },
      { 'segment-routing': { prefix: { '192.0.2.1/32': { index: { value: '1' }, absolute: { value: '17001' } } } } },
      { 'fast-reroute': { lfa: { local: { 'load-sharing': { disable: { 'level-1': {}, 'level-2': {} } }, 'priority-limit': { high: {} } } } } },
    ]) {
      expect(toOps(parse(isis), {})).toEqual([])
    }
  })

  it('leaves no node that means something without its options', () => {
    const before = parse(FULL)
    expect(toOps(before, { ldpSync: false })).toEqual([{ op: 'delete', path: path('ldp-sync') }])
    expect(
      toOps(before, { srv6Interface: '', srv6Locator: '', maxSegmentsLeft: '', maxEndPop: '', maxEncaps: '', maxEndD: '' }),
    ).toEqual([{ op: 'delete', path: path('segment-routing', 'srv6') }])
    expect(toOps(before, { localLow: '', localHigh: '' })).toEqual([
      { op: 'delete', path: path('segment-routing', 'local-block') },
    ])
    // VyOS can't delete the node itself.
    expect(toOps(before, { maxSegmentsLeft: '', maxEndPop: '', maxEncaps: '', maxEndD: '' })).toEqual(
      ['max-segs-left', 'max-end-pop', 'max-h-encaps', 'max-end-d'].map((key) => ({
        op: 'delete',
        path: path('segment-routing', 'srv6', 'node-msd', key),
      })),
    )
  })

  it('deletes the node of segment routing with the last option or prefix', () => {
    const off = [{ op: 'delete', path: path('segment-routing') }]
    const depth = parse({ 'segment-routing': { 'maximum-label-depth': '8' } })
    expect(toOps(depth, { labelDepth: '' })).toEqual(off)
    const prefix = parse({ 'segment-routing': { prefix: { '192.0.2.1/32': { index: { value: '1' } } } } })
    expect(toOps(prefix, { segments: [] })).toEqual(off)
    expect(toOps(prefix, { segments: [], labelDepth: '8' })).toEqual([
      { op: 'set', path: path('segment-routing', 'maximum-label-depth'), value: '8' },
      { op: 'delete', path: path('segment-routing', 'prefix', '192.0.2.1/32') },
    ])
    expect(toOps(depth, { labelDepth: '', overload: true })).toEqual([{ op: 'set', path: path('set-overload-bit') }, ...off])
  })

  it('changes the lists', () => {
    const before = parse(FULL)
    expect(
      toOps(before, {
        defaultRoutes: [{ place: 'ipv4 level-2', always: false, metric: '5', routeMap: 'DEFAULT' }],
        segments: [{ ...before.segments[0], kind: 'absolute', value: '17009', explicitNull: false }],
        noLoadSharing: 'both',
        priorityLimit: { 'level-1': '', 'level-2': 'medium' },
        tiebreakers: [{ ...before.tiebreakers[1], level1: false }],
        remoteLevel: '',
      }),
    ).toEqual([
      { op: 'delete', path: path('default-information', 'originate', 'ipv6', 'level-1') },
      { op: 'delete', path: path('default-information', 'originate', 'ipv4', 'level-2', 'always') },
      { op: 'delete', path: path('segment-routing', 'prefix', '2001:db8::1/128') },
      { op: 'delete', path: path('segment-routing', 'prefix', '192.0.2.1/32', 'index') },
      { op: 'set', path: path('segment-routing', 'prefix', '192.0.2.1/32', 'absolute', 'value'), value: '17009' },
      { op: 'delete', path: path('fast-reroute', 'lfa', 'local', 'load-sharing') },
      { op: 'set', path: path('fast-reroute', 'lfa', 'local', 'load-sharing', 'disable') },
      { op: 'delete', path: path('fast-reroute', 'lfa', 'local', 'priority-limit', 'critical', 'level-1') },
      { op: 'delete', path: path('fast-reroute', 'lfa', 'local', 'priority-limit', 'high', 'level-2') },
      { op: 'set', path: path('fast-reroute', 'lfa', 'local', 'priority-limit', 'medium', 'level-2') },
      { op: 'delete', path: path('fast-reroute', 'lfa', 'local', 'tiebreaker', 'downstream', 'index', '10') },
      { op: 'delete', path: path('fast-reroute', 'lfa', 'local', 'tiebreaker', 'node-protecting', 'index', '20', 'level-1') },
      { op: 'delete', path: path('fast-reroute', 'lfa', 'remote', 'prefix-list', 'FAR') },
      { op: 'set', path: path('fast-reroute', 'lfa', 'remote', 'prefix-list', 'FAR') },
    ])
  })
})

it('rejects what the routing service can not use', () => {
  const settings = parse(FULL)
  const check = (kind: 'index' | 'absolute', value: string, changed = {}) => {
    const segment = { ...settings.segments[0], kind, value }
    return segmentValueError(segment, { ...settings, ...changed, segments: [segment, settings.segments[1]] })
  }
  expect(check('index', '1000')).toBeUndefined()
  expect(check('index', '1001')).toMatch(/from 0 to 1000/)
  expect(check('index', '7999', { globalLow: '', globalHigh: '' })).toBeUndefined()
  expect(check('index', '8000', { globalLow: '', globalHigh: '' })).toMatch(/from 0 to 7999/)
  expect(check('index', '17002')).toMatch(/from 0 to 1000/)
  expect(check('absolute', '17002')).toMatch(/already/)
  expect(check('absolute', '15')).toMatch(/from 16/)

  const rule = (type: string, index: string, level1: boolean, level2: boolean) => ({ type, index, level1, level2 })
  const rules = [rule('downstream', '10', true, false), rule('downstream', '20', false, true), rule('downstream', '30', true, true), rule('node-protecting', '10', true, true)]
  expect(tiebreakerErrors(rules[0], rules.slice(0, 2))).toEqual({})
  expect(tiebreakerErrors(rules[2], rules).type).toMatch(/Already/)
  expect(tiebreakerErrors(rules[3], rules).index).toMatch(/number 10/)
  expect(tiebreakerErrors(rule('downstream', '256', true, false), []).index).toMatch(/from 1 to 255/)

  expect(isSpfDelayIncomplete(settings)).toBe(false)
  expect(isSpfDelayIncomplete({ ...settings, holddown: '' })).toBe(true)
})

describe('OpenFabric', () => {
  const PROTOCOLS = {
    openfabric: {
      net: '49.0001.1920.0000.2001.00',
      domain: {
        FAB: {
          'domain-password': { md5: '••••••••' },
          'fabric-tier': '0',
          'set-overload-bit': {},
          'lsp-gen-interval': '5',
          interface: { eth1: { 'address-family': { ipv4: {} }, passive: {} } },
        },
        TWO: { interface: { eth2: {} } },
      },
    },
  }

  it('reads and changes domains', () => {
    const [fab, two] = parseOpenfabricDomains(PROTOCOLS)
    const base = ['protocols', 'openfabric', 'domain']
    expect(openfabricDomainToOps(fab, structuredClone(fab))).toEqual([])
    expect(openfabricDomainToOps(two, structuredClone(two))).toEqual([])
    expect(openfabricDomainToOps(undefined, { ...two, name: 'NEW' })).toEqual([{ op: 'set', path: [...base, 'NEW'] }])
    expect(openfabricDomainToOps(fab, { ...fab, tier: '', overload: false, password: { ...fab.password, password: 'new' } })).toEqual([
      { op: 'delete', path: [...base, 'FAB', 'set-overload-bit'] },
      { op: 'delete', path: [...base, 'FAB', 'fabric-tier'] },
      { op: 'set', path: [...base, 'FAB', 'domain-password', 'md5'], value: 'new' },
    ])
    expect(parseOpenfabricInterfaces(PROTOCOLS)).toMatchObject([
      { domain: 'FAB', name: 'eth1', ipv4: true, ipv6: false, passive: true },
      { domain: 'TWO', name: 'eth2', ipv4: false },
    ])
  })
})

it('finds what uses an interface, a BFD profile, a route map and a prefix list, also in a VRF', () => {
  const protocols = {
    isis: {
      interface: { eth1: { bfd: { profile: 'fast' }, 'fast-reroute': { lfa: { 'level-1': { exclude: { interface: ['eth2'] } } } } } },
      redistribute: { ipv4: { static: { 'level-2': { 'route-map': 'X' } } }, ipv6: { bgp: { 'level-1': { 'route-map': 'X' } } } },
      'default-information': { originate: { ipv6: { 'level-1': { 'route-map': 'X' } } } },
      'fast-reroute': { lfa: { remote: { 'prefix-list': { X: {} } } } },
      'segment-routing': { srv6: { interface: 'dum0' } },
    },
  }
  for (const [config, prefix] of [
    [{ protocols }, 'Protocols: '],
    [{ vrf: { name: { red: { protocols } } } }, 'Protocols: VRF red '],
  ] as const) {
    expect(interfaceUses(config, 'eth1')).toEqual([`${prefix}IS-IS interface eth1`])
    expect(interfaceUses(config, 'eth2')).toEqual([`${prefix}IS-IS interface eth1`])
    expect(interfaceUses(config, 'dum0')).toEqual([`${prefix}IS-IS settings`])
    expect(bfdProfileUses(config, 'fast')).toEqual([`${prefix}IS-IS interface eth1`])
    expect(policyUses(config, 'route-map', 'X')).toEqual([
      `${prefix}IS-IS IPv4 redistribution of static`,
      `${prefix}IS-IS IPv6 redistribution of bgp`,
      `${prefix}IS-IS settings`,
    ])
    expect(policyUses(config, 'prefix-list', 'X')).toEqual([`${prefix}IS-IS settings`])
  }
  const openfabric = { protocols: { openfabric: { domain: { FAB: { interface: { eth1: {} } } } } } }
  expect(interfaceUses(openfabric, 'eth1')).toEqual(['Protocols: OpenFabric interface eth1'])
})

import { describe, expect, it } from 'vitest'
import {
  areLabelsStuck,
  blankOspfDefaultRoute,
  labelBlockErrors,
  ospfSettingsToOps,
  parseOspfSettings,
  segmentIndexError,
  stuckSegments,
  type OspfSettings,
} from './ospfSettingsForm'

const BASE = ['protocols']
const PATH = ['protocols', 'ospf']
const parse = (ospf: unknown) => parseOspfSettings({ ospf }, 'ospf')
const toOps = (before: OspfSettings, changed: Partial<OspfSettings>) =>
  ospfSettingsToOps(BASE, 'ospf', before, { ...before, ...changed })

const FULL = {
  parameters: { 'router-id': '192.0.2.1', 'abr-type': 'ibm' },
  'auto-cost': { 'reference-bandwidth': '1000' },
  'default-metric': '5',
  'maximum-paths': '4',
  'passive-interface': 'default',
  distance: { global: '90', ospf: { external: '95', 'inter-area': '94', 'intra-area': '93' } },
  'default-information': { originate: { always: {}, metric: '5', 'metric-type': '1', 'route-map': 'DEFAULT' } },
  'summary-address': { '10.0.0.0/8': { tag: '7' }, '172.16.0.0/12': { 'no-advertise': {} } },
  'access-list': { '10': { export: ['static', 'bgp'] }, '20': {} },
  neighbor: { '192.0.2.2': { priority: '1', 'poll-interval': '30' }, '192.0.2.3': {} },
  timers: { throttle: { spf: { delay: '100', 'initial-holdtime': '500', 'max-holdtime': '5000' } } },
  refresh: { timers: '100' },
  aggregation: { timer: '10' },
  'graceful-restart': {
    'grace-period': '60',
    helper: {
      enable: { 'router-id': ['192.0.2.2', '192.0.2.3'] },
      'planned-only': {},
      'no-strict-lsa-checking': {},
      'supported-grace-time': '100',
    },
  },
  'max-metric': { 'router-lsa': { administrative: {}, 'on-startup': '60', 'on-shutdown': '10' } },
  compatible: { rfc1583: {}, rfc7474: {} },
  capability: { opaque: {} },
  'log-adjacency-changes': { detail: {} },
  'segment-routing': {
    'maximum-label-depth': '8',
    'global-block': { 'low-label-value': '16000', 'high-label-value': '23999' },
    'local-block': { 'low-label-value': '15000', 'high-label-value': '15999' },
    prefix: { '192.0.2.1/32': { index: { value: '1', 'explicit-null': {} } }, '192.0.2.9/32': {} },
  },
  'mpls-te': { enable: {}, 'router-address': '192.0.2.1' },
  'ldp-sync': { holddown: '10' },
}

describe('ospfSettingsToOps', () => {
  it('leaves settings with every option as they are', () => {
    const before = parse(FULL)
    expect(before).toMatchObject({ abrType: 'ibm', opaque: true, helperRouters: ['192.0.2.2', '192.0.2.3'], avoid: true })
    expect(toOps(before, {})).toEqual([])
    // Nothing of it is lost on the way.
    const added = ospfSettingsToOps(BASE, 'ospf', parse({}), before)
    const words = (node: unknown): string[] =>
      typeof node === 'object' && node !== null ? Object.values(node).flatMap(words) : [String(node)]
    expect(added.flatMap(({ value }) => value ?? [])).toEqual(expect.arrayContaining(words(FULL)))
  })

  it('leaves odd but valid settings as they are', () => {
    for (const ospf of [
      { 'graceful-restart': { helper: { 'planned-only': {} } } },
      { 'mpls-te': { 'router-address': '192.0.2.1' } },
      { 'segment-routing': {}, 'ldp-sync': {}, 'log-adjacency-changes': {}, 'graceful-restart': {} },
      { timers: {}, capability: {}, compatible: {}, 'max-metric': { 'router-lsa': {} } },
    ]) {
      expect(toOps(parse(ospf), {})).toEqual([])
    }
  })

  it('reads the options of each version', () => {
    const protocols = {
      ospfv3: {
        distance: { global: '90', ospfv3: { external: '95' } },
        'graceful-restart': { helper: { enable: {}, 'lsa-check-disable': {} } },
      },
    }
    const before = parseOspfSettings(protocols, 'ospfv3')
    expect(before).toMatchObject({ distance: '90', distanceExternal: '95', helper: true, helperIgnoresChanges: true })
    expect(ospfSettingsToOps(BASE, 'ospfv3', before, { ...before, helperIgnoresChanges: false })).toEqual([
      { op: 'delete', path: ['protocols', 'ospfv3', 'graceful-restart', 'helper', 'lsa-check-disable'] },
    ])
  })

  it('uses the names that the router has', () => {
    const older = { parameters: { 'rfc1583-compatibility': {}, 'opaque-lsa': {} } }
    const before = parseOspfSettings({ ospf: older }, 'ospf', false)
    expect(before).toMatchObject({ rfc1583: true, opaque: false, opaqueLsa: true })
    const change = (from: OspfSettings, changed: Partial<OspfSettings>) =>
      ospfSettingsToOps(BASE, 'ospf', from, { ...from, ...changed }, false)
    expect(change(before, {})).toEqual([])
    expect(change(before, { rfc1583: false })).toEqual([
      { op: 'delete', path: [...PATH, 'parameters', 'rfc1583-compatibility'] },
    ])
    expect(change(parseOspfSettings({ ospf: {} }, 'ospf', false), { rfc1583: true })).toEqual([
      { op: 'set', path: [...PATH, 'parameters', 'rfc1583-compatibility'] },
    ])
  })

  it('removes a group with everything in it at once', () => {
    const before = parse(FULL)
    for (const [key, node] of [
      ['gracefulRestart', 'graceful-restart'],
      ['segmentRouting', 'segment-routing'],
      ['ldpSync', 'ldp-sync'],
      ['logChanges', 'log-adjacency-changes'],
    ] as const) {
      expect(toOps(before, { [key]: false })).toEqual([{ op: 'delete', path: [...PATH, node] }])
    }
  })

  it('forgets the chosen neighbors when it no longer helps any', () => {
    expect(toOps(parse(FULL), { helper: false })).toEqual([
      { op: 'delete', path: [...PATH, 'graceful-restart', 'helper', 'enable'] },
    ])
  })

  it('leaves no empty nodes that FRR rejects', () => {
    const before = parse({
      distance: { ospf: { external: '95' } },
      'segment-routing': { 'global-block': { 'low-label-value': '100', 'high-label-value': '200' } },
    })
    expect(toOps(before, { distanceExternal: '', globalLow: '', globalHigh: '' })).toEqual([
      { op: 'delete', path: [...PATH, 'distance', 'ospf'] },
      { op: 'delete', path: [...PATH, 'segment-routing', 'global-block'] },
    ])
  })

  it('knows that an empty node announces a default route', () => {
    const before = parse({ 'default-information': { originate: {} } })
    expect(before.defaultRoute.active).toBe(true)
    const originate = [...PATH, 'default-information', 'originate']
    expect(toOps(before, { defaultRoute: blankOspfDefaultRoute() })).toEqual([{ op: 'delete', path: originate }])
  })

  it('keeps announcing it when an option goes', () => {
    const before = parse({ 'default-information': { originate: { always: {} } } })
    expect(toOps(before, { defaultRoute: { ...before.defaultRoute, always: false } })).toEqual([
      { op: 'delete', path: [...PATH, 'default-information', 'originate', 'always'] },
    ])
  })

  it('changes the lists', () => {
    const before = parse(FULL)
    expect(
      toOps(before, {
        summaries: [{ prefix: '10.0.0.0/8', tag: '', hidden: true }],
        filters: [
          { list: '10', sources: ['static'] },
          { list: '20', sources: ['rip'] },
        ],
        neighbors: before.neighbors.slice(0, 1),
      }),
    ).toEqual([
      { op: 'delete', path: [...PATH, 'summary-address', '172.16.0.0/12'] },
      { op: 'delete', path: [...PATH, 'summary-address', '10.0.0.0/8', 'tag'] },
      { op: 'set', path: [...PATH, 'summary-address', '10.0.0.0/8', 'no-advertise'] },
      { op: 'delete', path: [...PATH, 'access-list', '10', 'export'], value: 'bgp' },
      { op: 'set', path: [...PATH, 'access-list', '20', 'export'], value: 'rip', additive: true },
      { op: 'delete', path: [...PATH, 'neighbor', '192.0.2.3'] },
    ])
  })
})

it('checks the label ranges like VyOS', () => {
  const check = (globalLow: string, globalHigh: string, localLow = '', localHigh = '') =>
    labelBlockErrors({ ...parse({}), globalLow, globalHigh, localLow, localHigh })
  expect(check('', '')).toEqual({})
  expect(check('100', '200')).toEqual({})
  expect(check('100', '200', '300', '400')).toEqual({})
  expect(check('100', '116', '300', '316')).toEqual({})
  expect(check('100', '115').global).toMatch(/at least 17/)
  expect(check('100', '200', '300', '315').local).toMatch(/at least 17/)
  for (const [low, high] of [['14000', '15000'], ['15999', '17000'], ['15100', '15200']]) {
    expect(check(low, high).global).toMatch(/^15000 to 15999 are only for this router/)
    expect(check(low, high, '300', '400')).toEqual({})
  }
  expect(check('100', '')).toEqual({ global: 'Enter both ends.' })
  expect(check('200', '100').global).toMatch(/has to be lower/)
  expect(check('100', '200', '300', '').local).toBe('Enter both ends.')
  expect(check('', '', '300', '400').local).toMatch(/for all routers too/)
  for (const [low, high] of [['50', '100'], ['150', '170'], ['200', '300'], ['50', '300']]) {
    expect(check('100', '200', low, high).local).toMatch(/must not be among/)
  }
})

it('checks the index of a prefix like VyOS', () => {
  const settings = (indexes: string[], globalLow = '', globalHigh = '') => ({
    ...parse({}),
    globalLow,
    globalHigh,
    segments: indexes.map((index, i) => ({ prefix: `192.0.2.${i}/32`, index, explicitNull: false, keepLabel: false })),
  })
  expect(segmentIndexError('7999', settings(['7999', '1', '']))).toBeUndefined()
  expect(segmentIndexError('8000', settings(['8000']))).toBe('Enter a number from 0 to 7999.')
  expect(segmentIndexError('101', settings(['101'], '100', '200'))).toBe('Enter a number from 0 to 100.')
  expect(segmentIndexError('9000', settings(['9000'], '20000', '30000'))).toBeUndefined()
  expect(segmentIndexError('5', settings(['5', '05']))).toBe('Another prefix has the index 5 already.')
  expect(segmentIndexError('', settings(['', '']))).toBeUndefined()
})

it('knows which labels can not be removed in one step', () => {
  const check = (globalLow: string, globalHigh: string, localLow = '', localHigh = '') =>
    areLabelsStuck({ ...parse({}), segmentRouting: true, globalLow, globalHigh, localLow, localHigh })
  expect(check('17000', '18000')).toBe(true)
  expect(check('17000', '18000', '15000', '15999')).toBe(true)
  expect(check('17000', '18000', '14000', '14999')).toBe(false)
  expect(check('16000', '23999')).toBe(false)
  expect(check('', '')).toBe(false)
})

it('knows which prefixes can not be deleted in one step', () => {
  const before = parse(FULL)
  expect(stuckSegments(before, before)).toEqual([])
  expect(stuckSegments(before, { ...before, segments: [] })).toEqual(['192.0.2.1/32'])
  expect(stuckSegments(before, { ...before, segments: [], segmentRouting: false })).toEqual([])
})

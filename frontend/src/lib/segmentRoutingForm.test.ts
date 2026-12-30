import { describe, expect, it } from 'vitest'
import {
  blankLocator,
  blankSegment,
  describeSegments,
  isSegmentRoutingUsed,
  locatorSizeError,
  locatorToOps,
  locatorUses,
  nextIndex,
  openLocators,
  parseLocators,
  parseSegmentLists,
  parseSegmentRouting,
  parseSrv6Interfaces,
  segmentListToOps,
  segmentRoutingProblems,
  segmentRoutingToOps,
  srv6InterfaceToOps,
} from './segmentRoutingForm'

const sr = (...rest: string[]) => ['protocols', 'segment-routing', ...rest]

const PROTOCOLS = {
  'segment-routing': {
    interface: { eth1: { srv6: { hmac: 'drop' } }, eth2: {} },
    srv6: {
      encapsulation: { 'source-address': '2001:db8::1' },
      locator: { MAIN: { prefix: '2001:db8:a::/48', 'block-len': '32', 'node-len': '16', 'behavior-usid': {}, format: 'usid-f3216' } },
    },
    'traffic-engineering': {
      'database-import-protocol': { ospf: {} },
      'segment-list': {
        WAY: {
          index: {
            '10': { mpls: { label: '16010' } },
            '20': {
              nai: { adjacency: { ipv4: { 'source-identifier': '192.0.2.1', 'destination-identifier': '192.0.2.2' } } },
            },
            '30': {
              mpls: { label: '16030' },
              nai: { prefix: { ipv6: { 'prefix-identifier': { '2001:db8::3/128': { algorithm: { 'strict-spf': {} } } } } } },
            },
            '40': {
              nai: {
                prefix: {
                  ipv4: {
                    'prefix-identifier': { '10.0.0.1/32': { algorithm: { spf: {} } }, '10.0.0.2/32': { algorithm: { spf: {} } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
}

it('leaves everything as it is without a change', () => {
  const settings = parseSegmentRouting(PROTOCOLS)
  expect(settings).toEqual({ sourceAddress: '2001:db8::1', importOspf: true, importIsis: false })
  expect(segmentRoutingToOps(settings, { ...settings }, true)).toEqual([])
  for (const iface of parseSrv6Interfaces(PROTOCOLS)) expect(srv6InterfaceToOps(iface, { ...iface })).toEqual([])
  for (const locator of parseLocators(PROTOCOLS)) expect(locatorToOps(locator, { ...locator })).toEqual([])
  for (const list of parseSegmentLists(PROTOCOLS)) expect(segmentListToOps(list, structuredClone(list))).toEqual([])
})

describe('SRv6', () => {
  it('deletes the empty node, which needs an interface', () => {
    const before = parseSegmentRouting(PROTOCOLS)
    const after = { ...before, sourceAddress: '' }
    expect(segmentRoutingToOps(before, after, true)).toEqual([{ op: 'delete', path: sr('srv6', 'encapsulation') }])
    expect(segmentRoutingToOps(before, after, false)).toEqual([{ op: 'delete', path: sr('srv6') }])
    expect(segmentRoutingProblems(PROTOCOLS)).toEqual([])
    expect(segmentRoutingProblems({ 'segment-routing': { srv6: {} } })).toHaveLength(1)
  })

  it('adds an interface', () => {
    expect(srv6InterfaceToOps(undefined, { name: 'eth3', hmac: '' })).toEqual([
      { op: 'set', path: sr('interface', 'eth3', 'srv6') },
    ])
    expect(srv6InterfaceToOps(undefined, { name: 'eth3', hmac: 'ignore' })).toEqual([
      { op: 'set', path: sr('interface', 'eth3', 'srv6', 'hmac'), value: 'ignore' },
    ])
  })

  it.each([
    ['2001:db8:a::/64', {}, true],
    ['2001:db8:a::/48', {}, false],
    ['2001:db8:a::/48', { blockBits: '32', nodeBits: '16' }, true],
    ['2001:db8:a::/48', { blockBits: '32', nodeBits: '16', format: 'usid-f3216' }, true],
    ['2001:db8:a::/48', { blockBits: '32', nodeBits: '16', format: 'uncompressed-f4024' }, false],
    ['2001:db8:a::/64', { format: 'usid-f3216' }, false],
    ['', {}, true],
  ])('checks the sizes for %s with %j', (prefix, options, isValid) => {
    expect(locatorSizeError({ ...blankLocator(), prefix, ...options }) === undefined).toBe(isValid)
  })

  it('finds what uses a locator', () => {
    const bgp = { srv6: { locator: 'MAIN' } }
    const isis = { 'segment-routing': { srv6: { locator: 'MAIN' } } }
    const config = { protocols: { bgp, isis }, vrf: { name: { red: { protocols: { bgp } }, blue: {} } } }
    expect(locatorUses(config, 'MAIN')).toEqual(['BGP', 'IS-IS', 'BGP of VRF red'])
    expect(locatorUses(config, 'OTHER')).toEqual([])
    expect(locatorUses(undefined, 'MAIN')).toEqual([])
  })
})

it('finds locators that no firewall rule protects', () => {
  const locators = parseLocators(PROTOCOLS)
  const open = (...rules: object[]) =>
    openLocators(locators, { ipv6: { prerouting: { raw: { rule: Object.fromEntries(rules.map((rule, i) => [i + 1, rule])) } } } })
  const rule = { action: 'drop', destination: { address: '2001:0DB8:a:0::/48' }, 'inbound-interface': { name: 'eth0' } }
  expect(open()).toEqual(['2001:db8:a::/48'])
  expect(open(rule)).toEqual([])
  expect(open({ ...rule, disable: {} }, { ...rule, action: 'accept' })).toEqual(['2001:db8:a::/48'])
  expect(open({ ...rule, destination: { address: '2001:db8:b::/48' } }, { action: 'drop' })).toEqual(['2001:db8:a::/48'])
  // Other packets still get through.
  for (const condition of [
    { protocol: 'tcp' },
    { source: { address: '2001:db8:c::/48' } },
    { destination: { ...rule.destination, port: '22' } },
  ]) {
    expect(open({ ...rule, ...condition })).toEqual(['2001:db8:a::/48'])
  }
  expect(open({ ...rule, description: 'SRv6', log: {}, 'log-options': { level: 'info' } })).toEqual([])
  expect(openLocators(locators, undefined)).toEqual(['2001:db8:a::/48'])
})

describe('segment lists', () => {
  const index = (...rest: string[]) => sr('traffic-engineering', 'segment-list', 'WAY', 'index', ...rest)
  const [list] = parseSegmentLists(PROTOCOLS)

  it('describes the way', () => {
    expect(describeSegments(list)).toBe('16010, 192.0.2.1 → 192.0.2.2, 2001:db8::3/128, 10.0.0.2/32')
    expect(nextIndex(list.segments)).toBe('50')
    expect(nextIndex([])).toBe('10')
  })

  it('replaces the place of a segment, and keeps the others', () => {
    const [first, second, third, fourth] = list.segments
    const segments = [
      { ...first, label: '16011' },
      { ...second, kind: 'prefix', prefix: '10.0.0.9/32' },
      { ...third, kind: '' },
      fourth,
      { ...blankSegment('50'), kind: 'adjacency', source: '2001:db8::1', destination: '2001:db8::2' },
    ]
    expect(segmentListToOps(list, { ...list, segments })).toEqual([
      { op: 'set', path: index('10', 'mpls', 'label'), value: '16011' },
      { op: 'set', path: index('50') },
      { op: 'delete', path: index('20', 'nai') },
      { op: 'set', path: index('20', 'nai', 'prefix', 'ipv4', 'prefix-identifier', '10.0.0.9/32', 'algorithm', 'spf') },
      { op: 'delete', path: index('30', 'nai') },
      { op: 'set', path: index('50', 'nai', 'adjacency', 'ipv6', 'source-identifier'), value: '2001:db8::1' },
      { op: 'set', path: index('50', 'nai', 'adjacency', 'ipv6', 'destination-identifier'), value: '2001:db8::2' },
    ])
    expect(segmentListToOps(list, { ...list, segments: [first] })).toEqual(
      ['20', '30', '40'].map((name) => ({ op: 'delete', path: index(name) })),
    )
  })
})

it('counts empty leftovers as not used', () => {
  expect(isSegmentRoutingUsed(PROTOCOLS)).toBe(true)
  expect(isSegmentRoutingUsed({ 'segment-routing': { 'traffic-engineering': {} } })).toBe(false)
  expect(isSegmentRoutingUsed({})).toBe(false)
})

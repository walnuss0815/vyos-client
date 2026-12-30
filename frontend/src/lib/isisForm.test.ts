import { describe, expect, it } from 'vitest'
import {
  blankIsisCommonSettings,
  blankIsisInterface,
  dropsLevel,
  identifyingAddress,
  isisInterfaceToOps,
  isIsisPassive,
  isisPasswordError,
  lspTimerErrors,
  netError,
  netFrom,
  parseIsisInterfaces,
  withRerouteMethod,
} from './isisForm'

const PATH = ['protocols', 'isis', 'interface', 'eth1']
const FULL = {
  bfd: { profile: 'fast' },
  'circuit-type': 'level-1',
  'fast-reroute': {
    lfa: { 'level-1': { enable: {}, exclude: { interface: ['eth2', 'eth3'] } } },
    'remote-lfa': { 'level-1': { tunnel: { 'mpls-ldp': {} }, 'maximum-metric': '50' } },
    'ti-lfa': { 'level-2': { 'node-protection': { 'link-fallback': {} } } },
  },
  'hello-interval': '5',
  'hello-multiplier': '4',
  'hello-padding': {},
  'ldp-sync': { holddown: '10' },
  metric: '20',
  network: { 'point-to-point': {} },
  'no-three-way-handshake': {},
  password: { md5: '••••••••' },
  priority: '7',
  'psnp-interval': '9',
}
const parse = (iface: unknown) => parseIsisInterfaces({ interface: { eth1: iface } })[0]

describe('the NET', () => {
  it('has the form that VyOS and its routing service accept', () => {
    for (const net of ['', '49.0001.1920.0000.2001.00', '49.1920.0000.2001.00', '49.0001.0002.0003.0004.0005.0006.abcd.EF01.2345.00']) {
      expect(netError(net), net).toBeUndefined()
    }
    for (const net of ['192.0.2.1', '49.0001.1920.0000.2001', '49.0001.1920.0000.2001.1', '49.001.1920.0000.2001.00', '49.00.00', 'x9.0001.1920.0000.2001.00']) {
      expect(netError(net), net).toMatch(/Enter a NET like/)
    }
    expect(netError('49.0001.1920.0000.2001.01')).toBe('Has to end with .00.')
  })

  it('can be made from an address', () => {
    expect(netFrom('192.0.2.1')).toBe('49.0001.1920.0000.2001.00')
    expect(netFrom('10.255.0.12')).toBe('49.0001.0102.5500.0012.00')
    expect(netError(netFrom('10.255.0.12')!)).toBeUndefined()
    expect(netFrom('2001:db8::1')).toBeUndefined()
  })

  it('uses a router ID, or the address of an interface that is always up', () => {
    const interfaces = {
      ethernet: { eth1: { address: ['dhcp', '192.0.2.1/24'], vif: { '5': { address: '198.51.100.1/24', vrf: 'red' } } } },
      loopback: { lo: { address: ['2001:db8::1/128', '10.255.0.1/32'] } },
    }
    expect(identifyingAddress({ ospf: { parameters: { 'router-id': '192.0.2.99' } } }, interfaces, '')).toBe('192.0.2.99')
    expect(identifyingAddress({}, interfaces, '')).toBe('10.255.0.1')
    expect(identifyingAddress({}, { ethernet: interfaces.ethernet }, '')).toBe('192.0.2.1')
    expect(identifyingAddress({}, interfaces, 'red')).toBe('198.51.100.1')
    expect(identifyingAddress({}, interfaces, 'blue')).toBeUndefined()
    expect(identifyingAddress(undefined, undefined, '')).toBeUndefined()
  })
})

describe('interfaces', () => {
  it('leaves them as they are if nothing was changed, also odd ones', () => {
    for (const iface of [
      FULL,
      {},
      { password: { md5: 'x', 'plaintext-password': 'x' } },
      { 'fast-reroute': { lfa: { 'level-1': { exclude: { interface: 'eth2' } } }, 'ti-lfa': {} }, network: {}, 'ldp-sync': {} },
      { 'address-family': { ipv4: {} }, 'csnp-interval': '5' },
    ]) {
      expect(isisInterfaceToOps(PATH, parse(iface), structuredClone(parse(iface)))).toEqual([])
    }
  })

  it('never contain a password', () => {
    expect(JSON.stringify(parse(FULL))).not.toContain('•')
    expect(parse(FULL).methods).toEqual(['md5'])
  })

  it('are created with all options, or bare', () => {
    const name = 'eth1'
    expect(isisInterfaceToOps(PATH, undefined, { ...blankIsisInterface(), name })).toEqual([{ op: 'set', path: PATH }])
    const ops = isisInterfaceToOps(PATH, undefined, { ...parse(FULL), password: 'secret' })
    expect(ops.every(({ op }) => op === 'set')).toBe(true)
    for (const expected of [
      { path: [...PATH, 'password', 'md5'], value: 'secret' },
      { path: [...PATH, 'bfd', 'profile'], value: 'fast' },
      { path: [...PATH, 'network', 'point-to-point'] },
      { path: [...PATH, 'fast-reroute', 'lfa', 'level-1', 'enable'] },
      { path: [...PATH, 'fast-reroute', 'lfa', 'level-1', 'exclude', 'interface'], value: 'eth3', additive: true },
      { path: [...PATH, 'fast-reroute', 'remote-lfa', 'level-1', 'maximum-metric'], value: '50' },
      { path: [...PATH, 'fast-reroute', 'ti-lfa', 'level-2', 'node-protection', 'link-fallback'] },
    ]) {
      expect(ops).toContainEqual({ op: 'set', ...expected })
    }
  })

  it('delete the options of a backup route together with it', () => {
    const before = parse(FULL)
    const reroute = {
      'level-1': withRerouteMethod(before.reroute['level-1'], { lfa: false, tiLfa: true }),
      'level-2': { ...before.reroute['level-2'], nodeProtection: false },
    }
    const path = [...PATH, 'fast-reroute']
    expect(isisInterfaceToOps(PATH, before, { ...before, reroute })).toEqual([
      { op: 'set', path: [...path, 'ti-lfa', 'level-1'] },
      { op: 'delete', path: [...path, 'lfa', 'level-1'] },
      { op: 'delete', path: [...path, 'remote-lfa', 'level-1'] },
      { op: 'delete', path: [...path, 'ti-lfa', 'level-2', 'node-protection'] },
    ])
  })

  it('never queue a tunnel without LFA, which VyOS rejects', () => {
    const before = parse({})
    const lfa = { ...withRerouteMethod(before.reroute['level-1'], { lfa: true, tiLfa: false }), tunnel: true, maxMetric: '5', exclude: ['eth2'] }
    const reroute = { ...before.reroute, 'level-1': withRerouteMethod(lfa, { lfa: false, tiLfa: true }) }
    expect(isisInterfaceToOps(PATH, before, { ...before, reroute })).toEqual([
      { op: 'set', path: [...PATH, 'fast-reroute', 'ti-lfa', 'level-1'] },
    ])
  })

  it('know what loses neighbors', () => {
    const both = ['level-1', 'level-2']
    for (const [before, after, levels, drops] of [
      ['level-1', 'level-1-2', both, false],
      ['level-1', '', both, false],
      ['', 'level-1-2', both, false],
      ['level-1-2', 'level-1', both, true],
      ['', 'level-2-only', both, true],
      ['level-1', 'level-2-only', both, true],
      ['', 'level-1', ['level-1'], false],
      ['', 'level-2-only', ['level-1'], true],
    ] as const) {
      expect(dropsLevel(before, after, [...levels]), `${before} to ${after}`).toBe(drops)
    }
    expect(isIsisPassive({ name: 'lo', passive: false })).toBe(true)
    expect(isIsisPassive({ name: 'eth1', passive: false })).toBe(false)
  })

  it('change, replace and remove the password', () => {
    const before = parse(FULL)
    const password = (...rest: string[]) => [...PATH, 'password', ...rest]
    const toOps = (authentication: string, value?: string) =>
      isisInterfaceToOps(PATH, before, { ...before, authentication, password: value })
    expect(toOps('md5', 'new')).toEqual([{ op: 'set', path: password('md5'), value: 'new' }])
    expect(toOps('plaintext-password', 'new')).toEqual([
      { op: 'delete', path: password('md5') },
      { op: 'set', path: password('plaintext-password'), value: 'new' },
    ])
    expect(toOps('')).toEqual([{ op: 'delete', path: password() }])
  })

  it('have passwords of up to 254 characters', () => {
    for (const password of [undefined, 'a'.repeat(254)]) expect(isisPasswordError(password)).toBeUndefined()
    for (const password of ['a'.repeat(255), 'a b', "a'b"]) expect(isisPasswordError(password)).toBeDefined()
  })
})

it('checks the times together', () => {
  const check = (lspGen: string, lspRefresh: string, lspLifetime: string) =>
    lspTimerErrors({ ...blankIsisCommonSettings(), lspGen, lspRefresh, lspLifetime })
  expect(check('', '', '')).toEqual({})
  expect(check('5', '400', '700')).toEqual({})
  expect(check('', '', '1000').lspLifetime).toMatch(/at least 1200/)
  expect(check('', '1000', '').lspRefresh).toMatch(/at most 900/)
  expect(check('20', '10', '').lspGen).toMatch(/less than 10/)
  expect(check('', '10', '').lspRefresh).toMatch(/more than 30/)
})

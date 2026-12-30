import { describe, expect, it } from 'vitest'
import {
  blankLdpNeighbor,
  changesSharedChoice,
  endedSessions,
  endsNeighborSession,
  isFamilyUnused,
  ldpInterfaceToOps,
  ldpNeighborToOps,
  ldpPasswordError,
  ldpProblems,
  ldpSettingsToOps,
  ldpStartToOps,
  mplsSettingsToOps,
  parseLdp,
  parseLdpInterfaces,
  parseLdpNeighbors,
  parseMpls,
  stuckTtl,
  withoutMpls,
} from './mplsForm'

const mpls = (...rest: string[]) => ['protocols', 'mpls', ...rest]
const ldp = (...rest: string[]) => mpls('ldp', ...rest)

const PROTOCOLS = {
  mpls: {
    interface: ['eth1', 'eth2'],
    parameters: { 'maximum-ttl': '64', 'no-propagate-ttl': {} },
    ldp: {
      'router-id': '10.255.0.1',
      interface: { eth1: { 'disable-establish-hello': {} }, eth3: {} },
      neighbor: { '10.255.0.2': { password: '••••••••', 'ttl-security': '2', 'session-holdtime': '60' } },
      parameters: { 'ordered-control': {}, 'transport-prefer-ipv4': {}, 'cisco-interop-tlv': {} },
      discovery: {
        'transport-ipv4-address': '10.255.0.1',
        'transport-ipv6-address': '2001:db8::1',
        'hello-ipv4-interval': '3',
        'hello-ipv6-holdtime': '9',
        'session-ipv4-holdtime': '60',
      },
      'targeted-neighbor': {
        ipv4: { enable: {}, address: ['10.255.0.8', '10.255.0.9'], 'hello-interval': '7', 'hello-holdtime': '21' },
        ipv6: { address: '2001:db8::9' },
      },
      import: { ipv4: { 'import-filter': { 'filter-access-list': '10', 'neighbor-access-list': '11' } } },
      export: {
        ipv4: { 'explicit-null': {} },
        ipv6: { 'export-filter': { 'filter-access-list6': '20', 'neighbor-access-list6': '21' } },
      },
      allocation: { ipv6: { 'access-list6': '22' } },
    },
  },
}

describe('MPLS', () => {
  it('leaves everything as it is without a change', () => {
    const before = parseMpls(PROTOCOLS)
    expect(before).toEqual({ interfaces: ['eth1', 'eth2'], maximumTtl: '64', hideHops: true })
    expect(mplsSettingsToOps(before, { ...before })).toEqual([])
    const settings = parseLdp(PROTOCOLS)
    expect(ldpSettingsToOps(settings, structuredClone(settings))).toEqual([])
    for (const iface of parseLdpInterfaces(PROTOCOLS)) expect(ldpInterfaceToOps(iface, { ...iface }, [])).toEqual([])
    for (const neighbor of parseLdpNeighbors(PROTOCOLS)) expect(ldpNeighborToOps(neighbor, { ...neighbor })).toEqual([])
  })

  it('knows when VyOS keeps an old TTL', () => {
    const committed = parseMpls(PROTOCOLS)
    expect(stuckTtl(committed, committed)).toBeUndefined()
    expect(stuckTtl(committed, { ...committed, hideHops: false })).toBe('hideHops')
    expect(stuckTtl(committed, { ...committed, maximumTtl: '' })).toBe('maximumTtl')
    const none = { ...committed, maximumTtl: '', hideHops: false }
    expect(stuckTtl(committed, none)).toBeUndefined()
    expect(mplsSettingsToOps(committed, none)).toEqual([{ op: 'delete', path: mpls('parameters') }])
  })
})

describe('LDP', () => {
  it('switches MPLS on for its interfaces', () => {
    const start = { routerId: ' 10.255.0.1 ', transportAddress: '2001:db8::1', interfaces: ['eth1', 'eth2'] }
    expect(ldpStartToOps(start, ['eth1'])).toEqual([
      { op: 'set', path: ldp('router-id'), value: '10.255.0.1' },
      { op: 'set', path: ldp('discovery', 'transport-ipv6-address'), value: '2001:db8::1' },
      { op: 'set', path: ldp('interface', 'eth1') },
      { op: 'set', path: ldp('interface', 'eth2') },
      { op: 'set', path: mpls('interface'), value: 'eth2', additive: true },
    ])
    expect(ldpInterfaceToOps(undefined, { name: 'eth4', noExtraHello: true }, ['eth1'])).toEqual([
      { op: 'set', path: ldp('interface', 'eth4', 'disable-establish-hello') },
      { op: 'set', path: mpls('interface'), value: 'eth4', additive: true },
    ])
    expect(withoutMpls(PROTOCOLS)).toEqual(['eth3'])
  })

  it('reads and removes the options of both families', () => {
    const before = parseLdp(PROTOCOLS)
    expect(before.ipv4).toMatchObject({ importNetworks: '10', importNeighbors: '11', targetedAccept: true })
    expect(before.ipv6).toMatchObject({ exportNetworks: '20', exportNeighbors: '21', allocate: '22' })
    const blank = parseLdp({})
    const after = {
      ...before,
      ipv4: { ...blank.ipv4, transportAddress: '10.255.0.1' },
      ipv6: { ...before.ipv6, transportAddress: '' },
    }
    expect(ldpSettingsToOps(before, after)).toEqual([
      { op: 'delete', path: ldp('discovery', 'hello-ipv4-interval') },
      { op: 'delete', path: ldp('discovery', 'session-ipv4-holdtime') },
      { op: 'delete', path: ldp('targeted-neighbor', 'ipv4') },
      { op: 'delete', path: ldp('import', 'ipv4') },
      { op: 'delete', path: ldp('export', 'ipv4') },
      { op: 'delete', path: ldp('discovery', 'transport-ipv6-address') },
    ])
    expect(isFamilyUnused(after.ipv6)).toBe(true)
    expect(isFamilyUnused(before.ipv6)).toBe(false)
    expect(isFamilyUnused(blank.ipv6)).toBe(false)
  })

  it('never puts a password into the form', () => {
    const [neighbor] = parseLdpNeighbors(PROTOCOLS)
    expect(neighbor).toMatchObject({ hasPassword: true, password: undefined })
    const path = ldp('neighbor', '10.255.0.2', 'password')
    expect(ldpNeighborToOps(neighbor, { ...neighbor, password: 'new' })).toEqual([{ op: 'set', path, value: 'new' }])
    expect(ldpNeighborToOps(neighbor, { ...neighbor, password: null })).toEqual([{ op: 'delete', path }])
    expect(ldpNeighborToOps(undefined, { ...blankLdpNeighbor(), name: '10.255.0.7' })).toEqual([
      { op: 'set', path: ldp('neighbor', '10.255.0.7') },
    ])
    expect(ldpPasswordError('a#b!c$d')).toBeUndefined()
    expect(ldpPasswordError('two words')).toBeDefined()
    expect(ldpPasswordError('a'.repeat(81))).toBeDefined()
    expect(ldpPasswordError("it's")).toBeDefined()
  })

  it('knows which changes end sessions', () => {
    const blank = parseLdp({})
    const before = {
      ...blank,
      routerId: '10.255.0.1',
      ipv4: { ...blank.ipv4, transportAddress: '10.255.0.1' },
      ipv6: { ...blank.ipv6, transportAddress: '2001:db8::1' },
    }
    const change = (family: 'ipv4' | 'ipv6', values: object) =>
      endedSessions(before, { ...before, [family]: { ...before[family], ...values } })
    expect(endedSessions(before, before)).toEqual([])
    expect(endedSessions(before, { ...before, routerId: '10.255.0.9' })).toBe('all')
    expect(endedSessions(before, { ...before, orderedControl: true })).toBe('all')
    expect(change('ipv4', { importNetworks: '10' })).toBe('all')
    expect(change('ipv6', { exportNetworks: '20' })).toBe('all')
    expect(change('ipv4', { importNetworks: '10', importNeighbors: '11' })).toBe('all')
    // VyOS ignores a list for the neighbors alone.
    expect(change('ipv4', { importNeighbors: '10' })).toEqual([])
    expect(change('ipv4', { allocate: '10', explicitNull: true, helloInterval: '4', targetedAccept: true })).toEqual([])
    expect(change('ipv4', { transportAddress: '10.255.0.3' })).toEqual(['ipv4'])
    expect(change('ipv6', { transportAddress: '' })).toEqual(['ipv6', 'bothFamilies'])
    const only4 = { ...before, ipv6: blank.ipv6 }
    expect(endedSessions(only4, before)).toEqual(['bothFamilies'])
    expect(endedSessions(blank, { ...blank, ipv6: before.ipv6 })).toEqual([])
    for (const choice of [{ preferIpv4: true }, { ciscoInterop: true }]) {
      expect(endedSessions(before, { ...before, ...choice })).toEqual(['bothFamilies'])
      expect(changesSharedChoice(before, { ...before, ...choice })).toBe(true)
      expect(endedSessions(only4, { ...only4, ...choice })).toEqual([])
      expect(changesSharedChoice(only4, { ...only4, ...choice })).toBe(false)
    }
    const targeted = { ...only4, ipv4: { ...only4.ipv4, targetedAccept: true, targetedNeighbors: ['10.255.0.8'] } }
    const changeTargeted = (values: object) => endedSessions(targeted, { ...targeted, ipv4: { ...targeted.ipv4, ...values } })
    expect(endedSessions(only4, targeted)).toEqual([])
    expect(changeTargeted({ targetedNeighbors: ['10.255.0.8', '10.255.0.9'], targetedInterval: '7' })).toEqual([])
    expect(changeTargeted({ targetedNeighbors: ['10.255.0.9'] })).toEqual(['targeted'])
    expect(changeTargeted({ targetedAccept: false })).toEqual(['targeted'])
    expect(endedSessions(only4, { ...only4, ipv6: { ...blank.ipv6, importNetworks: '20' } })).toEqual([])
  })

  it('knows which changes of a neighbor end its session', () => {
    const [neighbor] = parseLdpNeighbors(PROTOCOLS)
    expect(endsNeighborSession(neighbor, neighbor)).toBe(false)
    expect(endsNeighborSession(neighbor, { ...neighbor, sessionHoldtime: '90' })).toBe(true)
    expect(endsNeighborSession(neighbor, { ...neighbor, password: null })).toBe(true)
    expect(endsNeighborSession(undefined, { ...blankLdpNeighbor(), name: '10.255.0.7' })).toBe(false)
    expect(endsNeighborSession(undefined, { ...blankLdpNeighbor(), name: '10.255.0.7', ttlSecurity: '2' })).toBe(true)
  })

  it('says what VyOS needs', () => {
    expect(ldpProblems({ mpls: { interface: 'eth1' } })).toEqual([])
    expect(ldpProblems(PROTOCOLS)).toEqual([])
    expect(ldpProblems({ mpls: { ldp: {} } })).toHaveLength(3)
  })
})

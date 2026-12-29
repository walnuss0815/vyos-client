import { describe, expect, it } from 'vitest'
import { interfaceNameError, interfacesUnder, nextInterfaceName, parseInterfaceNames } from './interfaceParse'
import { interfaceUses } from './interfaceUses'
import { isMaskedPath } from './masking'
import { ipAclInterfaceToOps, ipRuleFormat, ipv6PairError, parseIpAclInterfaces } from './vppAclForm'
import { ipfixToOps, parseIpfix, timeoutsError, vppSflowToOps } from './vppExportForm'
import {
  buffersError,
  countCpus,
  hasOldVpp,
  HEAP_MIN,
  kernelGroupOf,
  missingResources,
  parseVpp,
  queuesError,
  sizeError,
  vppNeeds,
  vppSettingsToOps,
} from './vppForm'
import { memberError, tunnelEndErrors, vppBondFormat, vppBridgeFormat, vppGreFormat, vppLoopbackFormat } from './vppInterfaceForm'
import {
  blankCgnatRule,
  blankExclusion,
  blankNat44Rule,
  cgnatMemory,
  cgnatMemoryError,
  cgnatSharingError,
  coversPort,
  nat44RuleToOps,
  nat44ToOps,
  parseNat44,
  portWithProtocolError,
  sideError,
  twiceNatError,
  wholeInterfaceError,
} from './vppNatForm'
import { vppProblems } from './vppProblems'

const settings = (vpp: object = {}) => parseVpp({ settings: vpp })

describe('settings', () => {
  it('knows which versions have the VPP of these pages', () => {
    expect(['2025.11', '2026.02', '1.4.3', '1.5-stream-2025-Q2'].map(hasOldVpp)).toEqual([true, true, true, true])
    expect(['2026.03', '2026.11', '2026.12.24-0014-rolling', '', undefined].map(hasOldVpp)).toEqual(Array(5).fill(false))
  })

  it('adds, changes and removes cards, and keeps other options', () => {
    const before = settings({ interface: { eth1: { 'num-rx-queues': '2' }, eth2: {} }, 'poll-sleep-usec': '10' })
    const after = {
      ...before,
      cores: '2',
      pollSleep: '',
      cards: [{ ...before.cards[0], rxQueues: '' }, { name: 'eth3', rxQueues: '', txQueues: '', rxDescriptors: '', txDescriptors: '512' }],
    }
    const path = ['vpp', 'settings']
    expect(vppSettingsToOps(before, after)).toEqual([
      { op: 'set', path: [...path, 'resource-allocation', 'cpu-cores'], value: '2' },
      { op: 'delete', path: [...path, 'poll-sleep-usec'] },
      { op: 'delete', path: [...path, 'interface', 'eth2'] },
      { op: 'delete', path: [...path, 'interface', 'eth1', 'num-rx-queues'] },
      { op: 'set', path: [...path, 'interface', 'eth3', 'num-tx-desc'], value: '512' },
    ])
  })

  it('calculates what VPP needs like VyOS', () => {
    // 3G, 128M and 16384 buffers of 2048 bytes.
    expect(vppNeeds(settings({ interface: { eth1: {} } }))).toEqual({ cores: 1, minBuffers: 16384, pages2M: 1616, pages1G: 0 })
    // The number that VyOS itself asked for in this case.
    const large = settings({
      interface: { eth1: { 'num-rx-desc': '8192' }, eth2: {} },
      'resource-allocation': { 'cpu-cores': '2', memory: { 'main-heap-size': '5G', 'main-heap-page-size': '1G' } },
    })
    expect(vppNeeds(large)).toMatchObject({ cores: 2, minBuffers: 34560, pages1G: 5 })
  })

  it('says what is not reserved yet', () => {
    expect([countCpus(''), countCpus('2'), countCpus('2-3,5')]).toEqual([0, 1, 3])
    const needs = vppNeeds(settings({ interface: { eth1: {} } }))
    expect(missingResources(needs, { isolateCpus: '', pages2M: '1024', pages1G: '' })).toEqual([
      'Reserved CPUs: at least 1, now 0.',
      'Memory pages of 2 MB: at least 1616, now 1024.',
    ])
    expect(missingResources(needs, { isolateCpus: '2-3', pages2M: '2048', pages1G: '' })).toEqual([])
  })

  it('rejects what is too small for VyOS', () => {
    expect(sizeError('512M', HEAP_MIN)).toBe('At least 1G.')
    expect(sizeError('1048576K', HEAP_MIN)).toBeUndefined()
    expect(sizeError('3 GB')).toBe('Enter a size like 512M or 3G.')
    expect(sizeError('512M', 0, '1G')).toBe('At least as big as its pages, 1G.')
    expect(queuesError('2', '')).toBe('Not more than the processor cores: 1.')
    expect(queuesError('2', '3')).toBeUndefined()
    expect(buffersError('20000', 34560)).toMatch(/from 34560/)
    expect(buffersError('auto', 34560)).toBeUndefined()
  })

  it('finds the bond or bridge that a card is in', () => {
    const interfaces = {
      bonding: { bond0: { member: { interface: ['eth2', 'eth3'] } } },
      bridge: { br0: { member: { interface: { 'eth4.10': {} } } } },
    }
    expect(['eth2', 'eth4', 'eth5'].map((card) => kernelGroupOf(card, interfaces))).toEqual(['bond0', 'br0', undefined])
  })
})

describe('interfaces', () => {
  const interfaces = {
    ethernet: { eth1: { vif: { '10': {} } } },
    vpp: {
      bonding: { vppbond0: { member: { interface: 'eth1' }, vif: { '5': {} } } },
      bridge: { vppbr1: { member: { interface: { vpplo1: { bvi: {} } } } } },
      loopback: { vpplo1: {} },
    },
  }

  it('finds the names, what they run over and what uses them', () => {
    expect(parseInterfaceNames(interfaces).map(({ name }) => name)).toEqual(['eth1', 'eth1.10', 'vppbond0', 'vppbond0.5', 'vpplo1'])
    expect(interfacesUnder('vppbond0.5', interfaces)).toEqual(['vppbond0.5', 'vppbond0', 'eth1'])
    const vpp = { nat: { nat44: { interface: { inside: 'vppbond0' } } } }
    expect(interfaceUses({ interfaces, vpp }, 'vppbond0')).toEqual(['VPP dataplane: NAT44 settings'])
    expect(interfaceUses({ interfaces }, 'vpplo1')).toEqual(['VPP dataplane: Bridge vppbr1'])
  })

  it('starts the names of bridges at 1', () => {
    expect(nextInterfaceName('vppbr', [{ name: 'vppbr1' }], 1)).toBe('vppbr2')
    expect(interfaceNameError('vppbr0', 'vppbr', [], 1)).toBe('Use "vppbr" and a number, like vppbr1.')
    expect(interfaceNameError('vppbr1', 'vppbr', [], 1)).toBeUndefined()
    expect(interfaceNameError('dum', 'dum', [])).toBe('Use "dum" and a number, like dum0.')
  })

  it('queues the VLANs and members with their interface', () => {
    const path = ['interfaces', 'vpp', 'bonding', 'vppbond0']
    const vlan = { id: '5', description: '', addresses: ['192.0.2.1/24'], mtu: '', disabled: false }
    expect(vppBondFormat.toOps(path, undefined, { ...vppBondFormat.blank, members: ['eth1'], vlans: [vlan] })).toEqual([
      { op: 'set', path: [...path, 'member', 'interface'], value: 'eth1', additive: true },
      { op: 'set', path: [...path, 'vif', '5', 'address'], value: '192.0.2.1/24', additive: true },
    ])
    const bridge = ['interfaces', 'vpp', 'bridge', 'vppbr1']
    expect(vppBridgeFormat.toOps(bridge, undefined, { ...vppBridgeFormat.blank, members: [{ name: 'vpplo1', bvi: true }] })).toEqual([
      { op: 'set', path: [...bridge, 'member', 'interface', 'vpplo1', 'bvi'] },
    ])
    const loopback = ['interfaces', 'vpp', 'loopback', 'vpplo1']
    expect(vppLoopbackFormat.toOps(loopback, undefined, vppLoopbackFormat.blank)).toEqual([{ op: 'set', path: loopback }])
  })

  it('never sends the masked key of a GRE tunnel back', () => {
    const path = ['interfaces', 'vpp', 'gre', 'vppgre1']
    expect(isMaskedPath([...path, 'key'])).toBe(true)
    const before = vppGreFormat.parse({ key: '••••••••', remote: '192.0.2.2' })
    expect(before).toMatchObject({ key: undefined, isSet: { key: true } })
    expect(vppGreFormat.toOps(path, before, { ...before, description: 'x' })).toEqual([
      { op: 'set', path: [...path, 'description'], value: 'x' },
    ])
  })

  it('knows what can be a member of what', () => {
    const cards = ['eth1']
    expect(memberError('bond', 'eth2', cards)).toBe('eth2 is not a card of VPP.')
    expect(memberError('bridge', 'eth1.10', cards)).toMatch(/VLAN of a card/)
    expect(memberError('bridge', 'vppipip1', cards)).toMatch(/can't be a member of a bridge/)
    expect(memberError('cross-connect', 'vppbond0', cards)).toMatch(/can't be a member of a cross-connect/)
    expect(['eth1', 'vppbond0.5', 'vppvxlan1'].map((name) => memberError('bridge', name, cards))).toEqual(Array(3).fill(undefined))
    expect(memberError('cross-connect', 'eth1.10', cards)).toBeUndefined()
  })

  it('checks the ends of a tunnel', () => {
    expect(tunnelEndErrors({ source: '192.0.2.1', remote: '192.0.2.1' }, false).remote).toMatch(/another one/)
    expect(tunnelEndErrors({ source: '192.0.2.1', remote: '2001:db8::1' }, false).remote).toMatch(/Both addresses/)
    expect(tunnelEndErrors({ source: '', remote: '192.0.2.2' }, false)).toEqual({ source: false, remote: undefined })
  })
})

describe('NAT', () => {
  const nat44 = parseNat44({
    nat: {
      nat44: {
        interface: { inside: 'eth1', outside: 'eth2' },
        'address-pool': { translation: { interface: 'eth2' }, 'twice-nat': { address: '192.0.2.9' } },
      },
    },
  })

  it('removes an empty pool as a whole', () => {
    expect(nat44ToOps(nat44, { ...nat44, twicePoolAddresses: [], poolInterfaces: [], poolAddresses: ['192.0.2.8'] })).toEqual([
      { op: 'delete', path: ['vpp', 'nat', 'nat44', 'address-pool', 'translation', 'interface'], value: 'eth2' },
      { op: 'set', path: ['vpp', 'nat', 'nat44', 'address-pool', 'translation', 'address'], value: '192.0.2.8', additive: true },
      { op: 'delete', path: ['vpp', 'nat', 'nat44', 'address-pool', 'twice-nat'] },
    ])
  })

  it('checks rules like VyOS', () => {
    const rule = { ...blankNat44Rule('10'), localAddress: '10.0.0.5', externalAddress: '192.0.2.7' }
    expect(nat44RuleToOps(undefined, rule)).toHaveLength(2)
    expect(portWithProtocolError('80', '')).toBe('Choose a protocol too.')
    expect(portWithProtocolError('', 'tcp')).toMatch(/Enter a port/)
    expect(portWithProtocolError('80', 'tcp')).toBeUndefined()
    expect(portWithProtocolError('', 'all')).toBeUndefined()
    expect(twiceNatError({ ...rule, twiceNat: true }, nat44)).toBe('Needs a protocol and ports.')
    expect(twiceNatError({ ...rule, twiceNat: true, protocol: 'tcp' }, { ...nat44, twicePoolAddresses: [] })).toMatch(/pool/)
    expect(wholeInterfaceError('eth1.20')).toMatch(/VLAN/)
    const both = { inside: ['eth1'], outside: ['eth1'] }
    expect(sideError('outside', both, false, true)).toBe("eth1 can't be on both sides.")
    // VyOS accepts it for NAT44.
    expect(sideError('outside', both, false, false)).toBeFalsy()
  })
})

describe('ACLs', () => {
  it('removes empty TCP flags, which VyOS rejects without tcp', () => {
    const [rule] = ipRuleFormat.parse({
      acl: { ip: { 'tag-name': { web: { rule: { '10': { action: 'permit', protocol: 'tcp', 'tcp-flags': { 'is-set': 'syn' } } } } } } },
    })
    const path = ['vpp', 'acl', 'ip', 'tag-name', 'web', 'rule', '10']
    expect(ipRuleFormat.toOps(rule, rule, { ...rule, protocol: '', tcpFlags: [] })).toEqual([
      { op: 'delete', path: [...path, 'protocol'] },
      { op: 'delete', path: [...path, 'tcp-flags'] },
    ])
  })

  it('needs both sides for IPv6', () => {
    const rule = { ...ipRuleFormat.blank, sourcePrefix: '2001:db8::/32' }
    expect(ipv6PairError(rule)).toMatch(/::\/0/)
    expect(ipv6PairError({ ...rule, destinationPrefix: '192.0.2.0/24' })).toMatch(/both/)
    expect(ipv6PairError({ ...rule, destinationPrefix: '::/0' })).toBeUndefined()
    expect(ipv6PairError({ ...rule, sourcePrefix: '192.0.2.0/24' })).toBeUndefined()
  })

  it('keeps the order of the ACLs of an interface', () => {
    const [iface] = parseIpAclInterfaces({
      acl: { ip: { interface: { eth1: { input: { 'acl-tag': { '20': { 'tag-name': 'b' }, '5': { 'tag-name': 'a' } } } } } } },
    })
    expect(iface).toEqual({ name: 'eth1', input: ['a', 'b'], output: [] })
    const path = ['vpp', 'acl', 'ip', 'interface', 'eth1']
    expect(ipAclInterfaceToOps(iface, { ...iface, output: ['a'] })).toEqual([
      { op: 'set', path: [...path, 'output', 'acl-tag', '10', 'tag-name'], value: 'a' },
    ])
    expect(ipAclInterfaceToOps(iface, { ...iface, input: ['b'] })).toEqual([
      { op: 'delete', path: [...path, 'input'] },
      { op: 'set', path: [...path, 'input', 'acl-tag', '10', 'tag-name'], value: 'b' },
    ])
  })
})

describe('traffic export', () => {
  it('replaces the collector', () => {
    const before = parseIpfix({ ipfix: { interface: { eth1: {} }, collector: { '192.0.2.9': { 'source-address': '192.0.2.1' } } } })
    const [collector] = before.collectors
    expect(ipfixToOps(before, { ...before, collectors: [{ ...collector, address: '192.0.2.8' }] })).toEqual([
      { op: 'delete', path: ['vpp', 'ipfix', 'collector', '192.0.2.9'] },
      { op: 'set', path: ['vpp', 'ipfix', 'collector', '192.0.2.8', 'source-address'], value: '192.0.2.1' },
    ])
    expect(timeoutsError({ ...before, activeTimeout: '200' })).toMatch(/120/)
    expect(timeoutsError(before)).toBeUndefined()
  })

  it('switches the sFlow service on for VPP once', () => {
    const [before, after] = [
      { interfaces: [], headerBytes: '' },
      { interfaces: ['eth1'], headerBytes: '' },
    ]
    expect(vppSflowToOps(false)(before, after)[0]).toEqual({ op: 'set', path: ['system', 'sflow', 'vpp'] })
    expect(vppSflowToOps(true)(before, after)).toHaveLength(1)
    expect(vppSflowToOps(false)(after, after)).toEqual([])
  })
})

it('says which parts miss others', () => {
  const trees = { interfaces: {}, service: {}, system: {} }
  const cards = { settings: { interface: { eth1: {} } } }
  expect(vppProblems({ ...trees, vpp: {} })).toEqual([])
  expect(vppProblems({ ...trees, vpp: cards })).toEqual([])
  expect(
    vppProblems({
      ...trees,
      vpp: { nat: { nat44: {}, cgnat: {} }, acl: { ip: { 'tag-name': { web: {} } } }, sflow: { interface: 'eth1' } },
    }),
  ).toHaveLength(7)
  const left = { interfaces: { vpp: { loopback: { vpplo1: {} } } }, service: { monitoring: { prometheus: { 'vpp-exporter': {} } } } }
  expect(vppProblems({ ...trees, ...left, vpp: undefined })).toHaveLength(2)
  expect(vppProblems({ ...trees, ...left, vpp: cards })).toEqual([])
})

describe('CGNAT', () => {
  const GB = 2 ** 30

  it('knows how much memory the inside addresses need', () => {
    expect(cgnatMemory('100.64.0.0/22')).toBe(1024 * 24_000)
    expect([cgnatMemory(''), cgnatMemory('100.64.0.1/22')]).toEqual([0, 0])
    expect(cgnatMemoryError('100.64.0.0/15', 0, 3 * GB)).toBeUndefined()
    expect(cgnatMemoryError('100.64.0.0/14', 0, 3 * GB)).toBe('Needs 5.86 GB, but VPP only has 3.00 GB of main memory.')
    expect(cgnatMemoryError('100.64.0.0/16', cgnatMemory('100.66.0.0/15'), 3 * GB)).toMatch(/and the other rules 2.93 GB/)
    expect(cgnatMemoryError('100.64.0.0/10', 0, 500 * GB)).toMatch(/at most a \/11/)
  })

  it.each([
    ['100.64.0.0/28', '198.51.100.0/24', /at least as many inside as outside.*at most a \/28/],
    ['100.64.0.0/24', '198.51.100.0/24', undefined],
    ['100.64.0.0/16', '198.51.100.0/31', undefined],
    ['100.64.0.0/16', '198.51.100.0/32', /at least a \/31/],
    ['100.64.0.0/28', '', undefined],
  ])('checks that %s can share %s', (insidePrefix, outsidePrefix, error) => {
    const found = cgnatSharingError({ ...blankCgnatRule('10'), insidePrefix, outsidePrefix })
    if (error) expect(found).toMatch(error)
    else expect(found).toBeUndefined()
  })
})

it.each([
  [{}, true],
  [{ protocol: 'all' }, true],
  [{ protocol: 'tcp', localPort: '443' }, true],
  [{ protocol: 'tcp', localPort: '22' }, false],
  [{ protocol: 'udp', localPort: '443' }, false],
])('knows whether the exclusion %j keeps the app reachable', (values, covers) => {
  expect(coversPort({ ...blankExclusion('10'), ...values }, 443)).toBe(covers)
})

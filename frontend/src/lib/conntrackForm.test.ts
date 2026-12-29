import { describe, expect, it } from 'vitest'
import {
  BLANK_TIMEOUT_RULE,
  conntrackSettingsToOps,
  ignoreRuleToOps,
  ignoresEverything,
  parseConntrackSettings,
  parseIgnoreRules,
  parseTimeoutRules,
  readIgnoreRule,
  timeoutRuleToOps,
  usesConntrack,
} from './conntrackForm'

const settings = (conntrack: object) => parseConntrackSettings({ conntrack })
const LOG = ['system', 'conntrack', 'log']

describe('settings', () => {
  it('sets and clears options and helpers', () => {
    const before = settings({ 'table-size': '5000', tcp: { loose: 'disable' }, modules: { ftp: {}, sip: {} } })
    expect(
      conntrackSettingsToOps(before, { ...before, tableSize: '', flowAccounting: true, loose: '', modules: ['ftp', 'tftp'] }),
    ).toEqual([
      { op: 'delete', path: ['system', 'conntrack', 'table-size'] },
      { op: 'set', path: ['system', 'conntrack', 'flow-accounting'] },
      { op: 'delete', path: ['system', 'conntrack', 'tcp'] },
      { op: 'set', path: ['system', 'conntrack', 'modules', 'tftp'] },
      { op: 'delete', path: ['system', 'conntrack', 'modules', 'sip'] },
    ])
    expect(conntrackSettingsToOps(before, { ...before, modules: [] })).toEqual([
      { op: 'delete', path: ['system', 'conntrack', 'modules'] },
    ])
  })

  it('reads an event without protocols as all of them, and can reduce it to some', () => {
    const before = settings({ log: { event: { new: {} } } })
    expect(before.logNew).toEqual(['tcp', 'udp', 'icmp', 'other'])
    expect(conntrackSettingsToOps(before, before)).toEqual([])
    expect(conntrackSettingsToOps(before, { ...before, logNew: ['tcp'] })).toEqual([
      { op: 'delete', path: [...LOG, 'event', 'new'] },
      { op: 'set', path: [...LOG, 'event', 'new', 'tcp'] },
    ])
  })

  it('removes an event with its last protocol, and all of the log with the last event', () => {
    const before = settings({ log: { event: { new: { tcp: {} }, destroy: { udp: {} } }, 'log-level': 'debug' } })
    expect(conntrackSettingsToOps(before, { ...before, logNew: [] })).toEqual([
      { op: 'delete', path: [...LOG, 'event', 'new'] },
    ])
    expect(conntrackSettingsToOps(before, { ...before, logNew: [], logDestroy: [], logLevel: '' })).toEqual([
      { op: 'delete', path: LOG },
    ])
  })

  it('tells whether anything is set', () => {
    expect(usesConntrack({ conntrack: { modules: {}, ignore: { ipv4: {} } } })).toBe(false)
    expect(usesConntrack({ conntrack: { 'flow-accounting': {} } })).toBe(true)
    expect(usesConntrack({ conntrack: { ignore: { ipv6: { rule: { 10: {} } } } } })).toBe(true)
  })
})

describe('exceptions', () => {
  const PATH = ['system', 'conntrack', 'ignore', 'ipv4', 'rule', '10']
  const raw = {
    'inbound-interface': 'eth1',
    protocol: 'tcp',
    source: { group: { 'address-group': 'SERVERS' } },
    destination: { port: '80' },
    tcp: { flags: { syn: {}, not: { ack: {} } } },
  }

  it('changes only what differs, and leaves no empty node', () => {
    const [rule] = parseIgnoreRules({ conntrack: { ignore: { ipv4: { rule: { 10: raw } } } } })
    const values = readIgnoreRule(rule)
    expect(values).toMatchObject({ interfaceName: 'eth1', tcpFlags: ['syn'], tcpFlagsUnset: ['ack'] })
    expect(ignoreRuleToOps('ipv4', '10', raw, values)).toEqual([])
    expect(
      ignoreRuleToOps('ipv4', '10', raw, {
        ...values,
        interfaceName: '',
        source: { ...values.source, addressGroup: '' },
        tcpFlags: [],
        tcpFlagsUnset: [],
      }),
    ).toEqual([
      { op: 'delete', path: [...PATH, 'source'] },
      { op: 'delete', path: [...PATH, 'tcp'] },
      { op: 'delete', path: [...PATH, 'inbound-interface'] },
    ])
  })

  it('knows a rule that matches everything', () => {
    const values = readIgnoreRule({ family: 'ipv6', raw: undefined })
    expect(ignoreRuleToOps('ipv4', '10', undefined, values)).toEqual([{ op: 'set', path: PATH }])
    expect(ignoresEverything(values)).toBe(true)
    // VyOS ignores the MAC group.
    expect(ignoresEverything({ ...values, protocol: 'all', source: { ...values.source, macGroup: 'PHONES' } })).toBe(true)
    expect(ignoresEverything({ ...values, interfaceName: 'eth0' })).toBe(false)
    expect(ignoresEverything({ ...values, destination: { ...values.destination, address: '192.0.2.1' } })).toBe(false)
  })
})

describe('timeout rules', () => {
  const PATH = ['system', 'conntrack', 'timeout', 'custom', 'ipv6', 'rule', '10']

  it('replaces the protocol together with its timeouts', () => {
    const [rule] = parseTimeoutRules({
      conntrack: {
        timeout: {
          custom: {
            ipv6: { rule: { 10: { protocol: { tcp: { established: '600' } }, destination: { port: '22' }, x: {} } } },
          },
        },
      },
    })
    expect(rule).toMatchObject({ family: 'ipv6', tcp: true, tcpEstablished: '600', udp: false })
    expect(timeoutRuleToOps(rule, { ...rule, tcp: false, udp: true, udpReplied: '60' })).toEqual([
      { op: 'set', path: [...PATH, 'protocol', 'udp'] },
      { op: 'set', path: [...PATH, 'protocol', 'udp', 'replied'], value: '60' },
      { op: 'delete', path: [...PATH, 'protocol', 'tcp'] },
    ])
  })

  it('always sets the protocol of a new rule', () => {
    const rule = { ...BLANK_TIMEOUT_RULE, family: 'ipv6' as const, number: '10', tcp: true }
    expect(timeoutRuleToOps(undefined, rule)).toEqual([{ op: 'set', path: [...PATH, 'protocol', 'tcp'] }])
  })
})

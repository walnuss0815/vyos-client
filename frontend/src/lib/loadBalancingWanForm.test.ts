import { describe, expect, it } from 'vitest'
import {
  BLANK_WAN_INTERFACE,
  BLANK_WAN_RULE,
  describeWanCheck,
  newWanCheck,
  parseWanInterfaces,
  parseWanRules,
  parseWanSettings,
  wanInterfaceToOps,
  wanProblems,
  wanRuleToOps,
  wanSettingsToOps,
} from './loadBalancingWanForm'

const TREE = {
  wan: {
    'flush-connections': {},
    'sticky-connections': { inbound: {} },
    'interface-health': {
      eth0: {
        nexthop: 'dhcp',
        'failure-count': '3',
        test: {
          '0': { target: '192.0.2.1' },
          '1': { type: 'ttl', target: '192.0.2.2', 'ttl-limit': '3', 'resp-time': '2' },
          '2': { type: 'user-defined', 'test-script': '/config/scripts/check.sh' },
        },
      },
    },
    rule: {
      '10': {
        failover: {},
        limit: { rate: '10', burst: '20' },
        source: { group: { 'address-group': 'SERVERS' } },
        interface: { eth0: { weight: '5' }, eth1: {} },
      },
    },
  },
}
const rulePath = (...rest: string[]) => ['load-balancing', 'wan', 'rule', '10', ...rest]
const healthPath = (...rest: string[]) => ['load-balancing', 'wan', 'interface-health', 'eth0', ...rest]
const [eth0] = parseWanInterfaces(TREE)
const [rule] = parseWanRules(TREE)

describe('settings', () => {
  it('queues only what changed', () => {
    const settings = parseWanSettings(TREE)
    expect(settings).toMatchObject({ flushConnections: true, stickyInbound: true, disableSourceNat: false, hook: '' })
    expect(wanSettingsToOps(settings, { ...settings, disableSourceNat: true, hook: ' /config/scripts/a.sh ' })).toEqual([
      { op: 'set', path: ['load-balancing', 'wan', 'disable-source-nat'] },
      { op: 'set', path: ['load-balancing', 'wan', 'hook'], value: '/config/scripts/a.sh' },
    ])
  })

  it('leaves no empty sticky-connections, which means on', () => {
    const settings = parseWanSettings(TREE)
    expect(wanSettingsToOps(settings, { ...settings, stickyInbound: false })).toEqual([
      { op: 'delete', path: ['load-balancing', 'wan', 'sticky-connections'] },
    ])
  })
})

describe('problems', () => {
  it('needs an interface as soon as anything is set', () => {
    expect(wanProblems({})).toEqual([])
    expect(wanProblems({ wan: { 'interface-health': {}, rule: {} } })).toEqual([])
    expect(wanProblems({ wan: { 'interface-health': {}, 'flush-connections': {} } })).toHaveLength(1)
    expect(wanProblems({ wan: { rule: { '10': { exclude: {} } } } })).toHaveLength(1)
  })

  it('names rules with an interface that is missing', () => {
    expect(wanProblems(TREE)).toEqual(['There is no WAN interface eth1, but rule 10 uses it.'])
  })
})

describe('interfaces', () => {
  it('describes every kind of check with its options', () => {
    expect(eth0.checks.map(describeWanCheck)).toEqual([
      '0: ping 192.0.2.1, 5 s',
      '1: ttl 192.0.2.2, 3 hops, 2 s',
      '2: /config/scripts/check.sh',
    ])
  })

  it('numbers new checks from 0 and after the last one', () => {
    expect(newWanCheck([]).number).toBe('0')
    expect(newWanCheck(eth0.checks).number).toBe('3')
  })

  it('adds an interface with a check in one go', () => {
    const check = { ...newWanCheck([]), target: '192.0.2.1' }
    expect(wanInterfaceToOps(undefined, { ...BLANK_WAN_INTERFACE, name: 'eth0', nexthop: 'dhcp', checks: [check] })).toEqual([
      { op: 'set', path: healthPath('nexthop'), value: 'dhcp' },
      { op: 'set', path: healthPath('test', '0', 'target'), value: '192.0.2.1' },
    ])
  })

  it('changes and removes checks', () => {
    const [first, second] = eth0.checks
    expect(wanInterfaceToOps(eth0, { ...eth0, checks: [first, { ...second, ttlLimit: '' }] })).toEqual([
      { op: 'delete', path: healthPath('test', '2') },
      { op: 'delete', path: healthPath('test', '1', 'ttl-limit') },
    ])
  })
})

describe('rules', () => {
  it('queues nothing for an unchanged rule', () => {
    expect(rule).toMatchObject({ number: '10', failover: true, limited: true, limitRate: '10', limitPeriod: '' })
    expect(wanRuleToOps(rule, rule)).toEqual([])
  })

  it('adds a rule with its interfaces in one go', () => {
    expect(
      wanRuleToOps(undefined, {
        ...BLANK_WAN_RULE,
        number: '10',
        protocol: 'tcp',
        destination: { ...BLANK_WAN_RULE.destination, port: '443' },
        interfaces: [
          { name: 'eth0', weight: '' },
          { name: 'eth1', weight: '2' },
        ],
      }),
    ).toEqual([
      { op: 'set', path: rulePath('protocol'), value: 'tcp' },
      { op: 'set', path: rulePath('destination', 'port'), value: '443' },
      { op: 'set', path: rulePath('interface', 'eth0') },
      { op: 'set', path: rulePath('interface', 'eth1', 'weight'), value: '2' },
    ])
  })

  it('removes the whole limit, because an empty one still limits', () => {
    expect(wanRuleToOps(rule, { ...rule, limited: false })).toEqual([{ op: 'delete', path: rulePath('limit') }])
    expect(wanRuleToOps(rule, { ...rule, limitBurst: '' })).toEqual([{ op: 'delete', path: rulePath('limit', 'burst') }])
  })

  it('drops failover and the limit from excluded traffic', () => {
    expect(wanRuleToOps(rule, { ...rule, exclude: true })).toEqual([
      { op: 'set', path: rulePath('exclude') },
      { op: 'delete', path: rulePath('failover') },
      { op: 'delete', path: rulePath('limit') },
    ])
  })
})

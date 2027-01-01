import { describe, expect, it } from 'vitest'
import type { FirewallRule } from './firewallTypes'
import type { PendingChange } from '../store/pendingChanges'
import { MASK_PLACEHOLDER } from './masking'
import { applyOp } from './queuedRows'
import { parseRulesets, rulePath, rulesetPath, type RulesetRef } from './firewallParse'
import {
  blankRuleFormValues,
  bridgeConflict,
  hasOtherRuleConditions,
  readRule,
  reorderRuleOps,
  ruleAbilities,
  ruleFormToOps,
  ruleToFormValues,
  weekdaysOf,
} from './firewallRuleForm'
import { isRuleMoveQueued, subtreeToSetOps } from './ruleOrder'

const ref = { id: 'forward', kind: 'base' as const, family: 'ipv4' as const }

const toOps = (
  ref: RulesetRef,
  number: string,
  rule: FirewallRule | undefined,
  values: ReturnType<typeof blankRuleFormValues>,
) => ruleFormToOps(rulePath(ref, number), ref.family, rule?.raw, values)

/** A rule from its configuration. */
const emptyRule = ({ number = '10', ...raw }: { number?: string; [option: string]: unknown } = {}): FirewallRule =>
  parseRulesets({ ipv4: { name: { X: { rule: { [number]: raw } } } } })[0].rules[0]

describe('ruleFormToOps - creating a new rule (before = undefined)', () => {
  it('queues only the fields the user actually filled in', () => {
    const values = blankRuleFormValues()
    values.action = 'accept'
    values.protocol = 'tcp'
    values.destination.port = '443'

    const ops = toOps(ref, '10', undefined, values)

    expect(ops).toEqual(
      expect.arrayContaining([
        { op: 'set', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'action'], value: 'accept' },
        { op: 'set', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'protocol'], value: 'tcp' },
        {
          op: 'set',
          path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'destination', 'port'],
          value: '443',
        },
      ]),
    )
    // Nothing else should be queued for fields left blank.
    expect(ops).toHaveLength(3)
  })

  it('queues a flag set for log/disabled when checked', () => {
    const values = blankRuleFormValues()
    values.action = 'drop'
    values.log = true
    values.disabled = true

    const ops = toOps(ref, '10', undefined, values)

    expect(ops).toContainEqual({
      op: 'set',
      path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'log'],
    })
    expect(ops).toContainEqual({
      op: 'set',
      path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'disable'],
    })
  })

  it('queues nothing at all for a completely blank form', () => {
    expect(toOps(ref, '10', undefined, blankRuleFormValues())).toEqual([])
  })
})

describe('ruleFormToOps - editing an existing rule', () => {
  it('queues nothing when the form is unchanged', () => {
    const rule = emptyRule({ action: 'accept', protocol: 'tcp', description: 'allow web' })
    const ops = toOps(ref, '10', rule, ruleToFormValues(rule))
    expect(ops).toEqual([])
  })

  it('queues only the changed field', () => {
    const rule = emptyRule({ action: 'accept', protocol: 'tcp' })
    const values = ruleToFormValues(rule)
    values.protocol = 'udp'

    const ops = toOps(ref, '10', rule, values)

    expect(ops).toEqual([
      { op: 'set', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'protocol'], value: 'udp' },
    ])
  })

  it('queues a delete when a previously-set field is cleared', () => {
    const rule = emptyRule({ description: 'old description' })
    const values = ruleToFormValues(rule)
    values.description = ''

    const ops = toOps(ref, '10', rule, values)

    expect(ops).toEqual([
      { op: 'delete', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'description'] },
    ])
  })

  // Regression test: this used to check the raw (untrimmed) value, so
  // whitespace-only input queued a `set` with a literal whitespace
  // value instead of being treated the same as actually clearing the
  // field.
  it('treats a whitespace-only field the same as clearing it', () => {
    const rule = emptyRule({ description: 'old description' })
    const values = ruleToFormValues(rule)
    values.description = '   '

    const ops = toOps(ref, '10', rule, values)

    expect(ops).toEqual([
      { op: 'delete', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'description'] },
    ])
  })

  it('queues a flag delete when log/disabled is unchecked', () => {
    const rule = emptyRule({ log: {}, disable: {} })
    const values = ruleToFormValues(rule)
    values.log = false
    values.disabled = false

    const ops = toOps(ref, '10', rule, values)

    expect(ops).toEqual(
      expect.arrayContaining([
        { op: 'delete', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'log'] },
        { op: 'delete', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'disable'] },
      ]),
    )
    expect(ops).toHaveLength(2)
  })

  it('handles nested source/destination group changes independently', () => {
    const rule = emptyRule({
      source: { group: { 'address-group': 'OLD' } },
      destination: { port: '80' },
    })
    const values = ruleToFormValues(rule)
    values.source.addressGroup = 'NEW'
    values.destination.portGroup = 'WEB'

    const ops = toOps(ref, '10', rule, values)

    expect(ops).toEqual(
      expect.arrayContaining([
        {
          op: 'set',
          path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'source', 'group', 'address-group'],
          value: 'NEW',
        },
        {
          op: 'set',
          path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'destination', 'group', 'port-group'],
          value: 'WEB',
        },
      ]),
    )
    // destination.port ('80') was untouched, so it must NOT be re-queued.
    expect(ops.some((o) => o.path.includes('port') && !o.path.includes('group'))).toBe(false)
  })

  it('builds paths for a custom ruleset correctly', () => {
    const customRef = { id: 'WAN-LAN-v4', kind: 'custom' as const, family: 'ipv4' as const }
    const values = blankRuleFormValues()
    values.action = 'accept'

    const ops = toOps(customRef, '20', undefined, values)

    expect(ops).toEqual([
      { op: 'set', path: ['firewall', 'ipv4', 'name', 'WAN-LAN-v4', 'rule', '20', 'action'], value: 'accept' },
    ])
  })

  // Regression coverage for the one field whose config-tree node name
  // is family-dependent (icmp vs icmpv6) - see
  // firewallTypes.ts's FirewallFamily doc comment.
  it('uses the icmp node for an ipv4 ruleset', () => {
    const values = blankRuleFormValues()
    values.icmpTypeName = 'echo-request'

    const ops = toOps(ref, '10', undefined, values)

    expect(ops).toContainEqual({
      op: 'set',
      path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', 'icmp', 'type-name'],
      value: 'echo-request',
    })
  })

  it('uses the icmpv6 node for an ipv6 ruleset', () => {
    const ipv6Ref = { id: 'forward', kind: 'base' as const, family: 'ipv6' as const }
    const values = blankRuleFormValues()
    values.icmpTypeName = 'echo-request'

    const ops = toOps(ipv6Ref, '10', undefined, values)

    expect(ops).toContainEqual({
      op: 'set',
      path: ['firewall', 'ipv6', 'forward', 'filter', 'rule', '10', 'icmpv6', 'type-name'],
      value: 'echo-request',
    })
  })
})

describe('ruleFormToOps - with the raw configuration of the rule', () => {
  const path = (...rest: string[]) => ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', ...rest]

  function edit(raw: object, change: (values: ReturnType<typeof blankRuleFormValues>) => void) {
    const [{ rules }] = parseRulesets({ ipv4: { forward: { filter: { rule: { '10': raw } } } } })
    const values = ruleToFormValues(rules[0])
    change(values)
    return toOps(ref, '10', rules[0], values)
  }

  it('drops the jump target with the action jump', () => {
    const ops = edit({ action: 'jump', 'jump-target': 'X' }, (values) => (values.action = 'accept'))
    expect(ops).toEqual([
      { op: 'set', path: path('action'), value: 'accept' },
      { op: 'delete', path: path('jump-target') },
    ])
  })

  it('ignores a jump target that was typed before another action was chosen', () => {
    const ops = edit({ action: 'drop' }, (values) => Object.assign(values, { action: 'accept', jumpTarget: 'X' }))
    expect(ops).toEqual([{ op: 'set', path: path('action'), value: 'accept' }])
  })

  it('drops what VyOS only accepts with the old action, and keeps everything else', () => {
    const raw = { action: 'queue', queue: '1-2', 'queue-options': 'fanout', state: 'new', limit: { rate: '5/minute' } }
    expect(edit(raw, (values) => (values.action = 'drop'))).toEqual([
      { op: 'set', path: path('action'), value: 'drop' },
      { op: 'delete', path: path('queue') },
      { op: 'delete', path: path('queue-options'), value: 'fanout' },
    ])
    expect(edit(raw, (values) => (values.log = true))).toEqual([{ op: 'set', path: path('log') }])
  })

  // VyOS refuses to commit a rule with an empty node.
  it('deletes a node as a whole if nothing is left in it', () => {
    const raw = {
      action: 'accept',
      source: { group: { 'address-group': 'A' } },
      destination: { address: '192.0.2.1', group: { 'port-group': 'P' } },
      'inbound-interface': { name: 'eth1' },
      icmp: { 'type-name': 'echo-request' },
    }
    const ops = edit(raw, (values) => {
      values.source.addressGroup = ''
      values.destination.portGroup = ''
      values.inboundInterface = ''
      values.icmpTypeName = ''
    })
    expect(ops).toEqual([
      { op: 'delete', path: path('source') },
      { op: 'delete', path: path('destination', 'group') },
      { op: 'delete', path: path('inbound-interface') },
      { op: 'delete', path: path('icmp') },
    ])
  })

  it('keeps a node with settings the form does not know', () => {
    const raw = { action: 'accept', source: { address: '192.0.2.1', geoip: { 'something-new': '1' } }, icmp: { 'type-name': 'redirect', 'something-new': '1' } }
    const ops = edit(raw, (values) => {
      values.source.address = ''
      values.icmpTypeName = ''
    })
    expect(ops).toEqual([
      { op: 'delete', path: path('icmp', 'type-name') },
      { op: 'delete', path: path('source', 'address') },
    ])
  })

  it('replaces one source with another without deleting the node', () => {
    const ops = edit({ action: 'accept', source: { address: '192.0.2.1' } }, (values) => {
      values.source.address = ''
      values.source.networkGroup = 'NETS'
    })
    expect(ops).toEqual([
      { op: 'delete', path: path('source', 'address') },
      { op: 'set', path: path('source', 'group', 'network-group'), value: 'NETS' },
    ])
  })
})

describe('isRuleMoveQueued', () => {
  const isMoveQueued = (of: typeof ref, changes: PendingChange[]) => isRuleMoveQueued(rulesetPath(of, 'rule'), changes)
  const queue = (group: string, ops: PendingChange['op'][]) => ops.map((op, i): PendingChange => ({ id: `${group}${i}`, label: '', group, op }))
  const rules = ['10', '20', '30'].map((number) => emptyRule({ number, action: 'accept' }))
  const [first] = rules

  it('recognizes every move', () => {
    expect(isMoveQueued(ref, queue('a', reorderRuleOps(ref, rules, 0, 2)))).toBe(true)
    const dense = ['1', '2', '3'].map((number) => emptyRule({ number, action: 'accept' }))
    expect(isMoveQueued(ref, queue('a', reorderRuleOps(ref, dense, 2, 0)))).toBe(true)
  })

  it('does not mistake other changes for one', () => {
    const base = ['firewall', 'ipv4', 'forward', 'filter', 'rule']
    const deletion = queue('a', [{ op: 'delete', path: [...base, '10'] }])
    const addition = queue('b', toOps(ref, '40', undefined, ruleToFormValues(first)))
    expect(isMoveQueued(ref, [...deletion, ...addition])).toBe(false)
    expect(isMoveQueued({ ...ref, id: 'input' }, queue('a', reorderRuleOps(ref, rules, 0, 2)))).toBe(false)
  })
})

describe('reorderRuleOps', () => {
  function rule(number: string, overrides: Record<string, unknown> = {}): FirewallRule {
    return emptyRule({ number, action: 'accept', ...overrides })
  }

  it('returns [] for a no-op move (same index)', () => {
    const rules = [rule('10'), rule('20'), rule('30')]
    expect(reorderRuleOps(ref, rules, 1, 1)).toEqual([])
  })

  it('returns [] for an out-of-bounds index', () => {
    const rules = [rule('10'), rule('20')]
    expect(reorderRuleOps(ref, rules, 0, 5)).toEqual([])
    expect(reorderRuleOps(ref, rules, -1, 0)).toEqual([])
  })

  it('renumbers only the moved rule when a gap exists between its new neighbors', () => {
    const rules = [rule('10'), rule('20'), rule('30')]
    // Move rule 30 (index 2) to the front (index 0): new neighbors are
    // [none, 10] -> floor(10/2) = 5, well clear of both.
    const ops = reorderRuleOps(ref, rules, 2, 0)

    expect(ops).toEqual([
      { op: 'delete', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '30'] },
      { op: 'set', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '5', 'action'], value: 'accept' },
    ])
  })

  it('places a rule moved to the very back above the current last rule', () => {
    const rules = [rule('10'), rule('20'), rule('30')]
    // Move rule 10 (index 0) to the last position (index 2): its only
    // new neighbor is 30 (nothing after it), so it should land above 30.
    const ops = reorderRuleOps(ref, rules, 0, 2)
    const setOp = ops.find((o) => o.op === 'set')
    // prev=30, no next -> prev+10 = 40.
    expect(setOp?.path).toEqual(['firewall', 'ipv4', 'forward', 'filter', 'rule', '40', 'action'])
  })

  it('stays below the highest number VyOS allows', () => {
    const setNumber = (numbers: string[]) =>
      reorderRuleOps(ref, numbers.map((number) => rule(number)), 0, numbers.length - 1).find((op) => op.op === 'set')?.path[5]
    expect(setNumber(['10', '999990'])).toBe('999995')
    expect(setNumber(['10', '999999'])).toBe('10')
  })

  it('places a rule moved between two others at the midpoint', () => {
    const rules = [rule('10'), rule('20'), rule('30'), rule('40')]
    // Move rule 40 (index 3) to between 10 and 20 (index 1).
    const ops = reorderRuleOps(ref, rules, 3, 1)
    const setOp = ops.find((o) => o.op === 'set')
    // prev=10, next=20 -> 10 + floor((20-10)/2) = 15.
    expect(setOp?.path).toEqual(['firewall', 'ipv4', 'forward', 'filter', 'rule', '15', 'action'])
  })

  it('falls back to a full renumber when moving to the front leaves no room (next=1)', () => {
    const rules = [rule('1'), rule('10'), rule('20')]
    // Move rule 20 (index 2) to the front (index 0): next=1, no
    // integer fits below it.
    const ops = reorderRuleOps(ref, rules, 2, 0)

    // All three rules get a clean 10-spaced sequence matching the new
    // order: [20, 1, 10] -> [10, 20, 30].
    const deletes = ops.filter((o) => o.op === 'delete').map((o) => o.path.at(-1))
    const sets = ops.filter((o) => o.op === 'set')
    expect(deletes.sort()).toEqual(['1', '10', '20'].sort())
    expect(sets.map((o) => o.path.at(-2))).toEqual(expect.arrayContaining(['10', '20', '30']))
  })

  it('falls back to a full renumber when moving between two consecutive numbers', () => {
    const rules = [rule('10'), rule('11'), rule('20')]
    // Move rule 20 (index 2) to between 10 and 11 (index 1): no
    // integer strictly between 10 and 11.
    const ops = reorderRuleOps(ref, rules, 2, 1)

    const deletes = ops.filter((o) => o.op === 'delete')
    expect(deletes.length).toBeGreaterThan(0)
    // Every op is a delete before any set (see the function's own doc
    // comment for why this ordering matters).
    const firstSetIndex = ops.findIndex((o) => o.op === 'set')
    const lastDeleteIndex = ops.map((o) => o.op).lastIndexOf('delete')
    expect(lastDeleteIndex).toBeLessThan(firstSetIndex)
  })

  it('only emits ops for rules whose number actually changes in a full renumber', () => {
    // Already a clean 10-spaced sequence; moving the middle rule to
    // the front with no gap forces a full renumber, but the rule that
    // ends up back at its own original number should not be touched.
    const rules = [rule('1'), rule('2'), rule('3')]
    const ops = reorderRuleOps(ref, rules, 2, 0)
    // New order: [3, 1, 2] -> renumbered [10, 20, 30]. None keep their
    // original number, so all three should appear.
    const deletedNumbers = ops.filter((o) => o.op === 'delete').map((o) => o.path.at(-1))
    expect(deletedNumbers).toHaveLength(3)
  })

  it('recreates every field of the moved rule at its new number, not just a diff', () => {
    const rules = [
      rule('10', { action: 'accept', protocol: 'tcp', description: 'allow web' }),
      rule('20'),
      rule('30'),
    ]
    const ops = reorderRuleOps(ref, rules, 0, 2)

    const setPaths = ops.filter((o) => o.op === 'set').map((o) => o.path.join(' '))
    expect(setPaths).toEqual(
      expect.arrayContaining([
        'firewall ipv4 forward filter rule 40 action',
        'firewall ipv4 forward filter rule 40 protocol',
        'firewall ipv4 forward filter rule 40 description',
      ]),
    )
  })

  it('deletes the old rule number before setting any new number', () => {
    const rules = [rule('10'), rule('20'), rule('30')]
    const ops = reorderRuleOps(ref, rules, 2, 0)
    expect(ops[0]).toEqual({ op: 'delete', path: ['firewall', 'ipv4', 'forward', 'filter', 'rule', '30'] })
    expect(ops.slice(1).every((o) => o.op === 'set')).toBe(true)
  })
})

describe('reorderRuleOps - rules with settings the form does not model', () => {
  it('replays every leaf of the raw subtree under the new number', () => {
    const raw = {
      action: 'accept',
      state: { established: {}, related: {} },
      limit: { rate: '5/minute', burst: '10' },
      tcp: { flags: { not: { syn: {} } } },
    }
    const rules = [
      emptyRule({ number: '10', ...raw }),
      emptyRule({ number: '20', action: 'accept' }),
      emptyRule({ number: '30', action: 'accept' }),
    ]
    const ops = reorderRuleOps(ref, rules, 0, 2)
    const base = ['firewall', 'ipv4', 'forward', 'filter', 'rule']

    expect(ops[0]).toEqual({ op: 'delete', path: [...base, '10'] })
    expect(ops.slice(1)).toEqual([
      { op: 'set', path: [...base, '40', 'action'], value: 'accept' },
      { op: 'set', path: [...base, '40', 'state', 'established'] },
      { op: 'set', path: [...base, '40', 'state', 'related'] },
      { op: 'set', path: [...base, '40', 'limit', 'rate'], value: '5/minute' },
      { op: 'set', path: [...base, '40', 'limit', 'burst'], value: '10' },
      { op: 'set', path: [...base, '40', 'tcp', 'flags', 'not', 'syn'] },
    ])
  })
})

describe('subtreeToSetOps', () => {
  it('emits one set per leaf, array value and flag node', () => {
    const ops = subtreeToSetOps(['a'], {
      leaf: 'x',
      multi: ['1', '2'],
      flag: {},
      nested: { tag: { deep: 'y' } },
    })
    expect(ops).toEqual([
      { op: 'set', path: ['a', 'leaf'], value: 'x' },
      { op: 'set', path: ['a', 'multi'], value: '1', additive: true },
      { op: 'set', path: ['a', 'multi'], value: '2', additive: true },
      { op: 'set', path: ['a', 'flag'] },
      { op: 'set', path: ['a', 'nested', 'tag', 'deep'], value: 'y' },
    ])
  })

  it('sets the path itself for an empty object', () => {
    expect(subtreeToSetOps(['a', 'b'], {})).toEqual([{ op: 'set', path: ['a', 'b'] }])
  })
})

describe('ruleToFormValues', () => {
  it('normalizes undefined fields to empty strings/false', () => {
    const values = ruleToFormValues(emptyRule())
    expect(values.action).toBe('')
    expect(values.protocol).toBe('')
    expect(values.disabled).toBe(false)
    expect(values.log).toBe(false)
    expect(values.source).toEqual({
      address: '',
      addressMask: '',
      fqdn: '',
      port: '',
      macAddress: '',
      macAddressMask: '',
      addressGroup: '',
      networkGroup: '',
      ipv6AddressGroup: '',
      ipv6NetworkGroup: '',
      portGroup: '',
      macGroup: '',
      domainGroup: '',
      remoteGroup: '',
      dynamicGroup: '',
      countries: [],
      asNumbers: [],
      geoipInverse: false,
    })
  })
})

// One value for each option that the form has.
const COMMON = {
  action: 'accept',
  description: 'all of it',
  disable: {},
  protocol: 'tcp',
  state: ['new', 'invalid'],
  'inbound-interface': { name: 'eth1', group: 'LAN' },
  'outbound-interface': { name: 'eth0', group: 'WAN' },
  source: {
    address: '0.0.0.11',
    'address-mask': '0.0.0.255',
    fqdn: 'example.com',
    port: '80',
    'mac-address': '00:11:22:00:00:00',
    'mac-address-mask': 'ff:ff:ff:00:00:00',
    group: { 'address-group': 'A', 'network-group': 'N', 'domain-group': 'D', 'port-group': 'P', 'mac-group': 'M' },
    geoip: { asn: ['13335', '64496'] },
  },
  destination: {
    fqdn: 'example.com',
    group: { 'mac-group': 'M', 'remote-group': 'R', 'dynamic-address-group': '!Y' },
    geoip: { 'country-code': ['de', 'at'], 'inverse-match': {} },
  },
  'add-address-to-group': {
    'source-address': { 'address-group': 'Y', timeout: '1h' },
    'destination-address': { 'address-group': 'Z' },
  },
  limit: { rate: '5/minute', burst: '9' },
  recent: { count: '5', time: 'minute' },
  time: { startdate: '2026-12-24', starttime: '08:00', stopdate: '2026-12-26', stoptime: '18:00', weekdays: 'Monday' },
  tcp: { flags: { syn: {}, not: { ack: {}, rst: {} } }, mss: '1-500' },
  'packet-length': ['64', '100-200'],
  'packet-length-exclude': '9',
  dscp: ['10', '20-30'],
  'dscp-exclude': '40',
  'packet-type': 'host',
  fragment: { 'match-frag': {} },
  mark: '!5',
  'connection-mark': ['5', '6'],
  ipsec: { 'match-ipsec-in': {}, 'match-none-out': {} },
  'connection-status': { nat: 'destination' },
  'conntrack-helper': ['ftp', 'sip'],
  fib: { lookup: 'source-address', match: { 'route-type': '!unicast' } },
  gre: { version: 'gre', key: '7', 'inner-proto': 'ip', flags: { checksum: { unset: {} }, key: {}, sequence: { unset: {} } } },
  log: {},
  'log-options': { level: 'info', group: '2', 'snapshot-length': '100', 'queue-threshold': '5' },
  'last-used': {},
}
const SET = { mark: '1', 'connection-mark': '2', dscp: '3', 'tcp-mss': '1400' }
const ICMP = { 'type-name': 'redirect', type: '5', code: '1' }
const HOPS = { eq: '1', gt: '2', lt: '3' }

describe.each([
  ['ipv4' as const, { ...COMMON, icmp: ICMP, ttl: HOPS, set: { ...SET, ttl: '4' } }],
  ['ipv6' as const, { ...COMMON, icmpv6: ICMP, 'hop-limit': HOPS, set: { ...SET, 'hop-limit': '4' } }],
])('all options of an %s rule', (family, raw) => {
  const apply = (tree: unknown, ops: PendingChange['op'][]) => ops.reduce(applyOp, tree)

  it('are read and written back', () => {
    // The key is masked, so the form has it only when it is typed.
    const values = { ...readRule(family, raw), greKey: '7' }
    expect(apply(undefined, ruleFormToOps([], family, undefined, values))).toEqual({
      ...raw,
      'packet-length-exclude': ['9'],
      'dscp-exclude': ['40'],
      fib: { ...raw.fib, lookup: ['source-address'] },
    })
    expect(ruleFormToOps([], family, raw, readRule(family, raw))).toEqual([])
    expect(hasOtherRuleConditions({ family, raw })).toBe(false)
  })

  it('are removed without leaving an empty node', () => {
    const ops = ruleFormToOps([], family, raw, { ...blankRuleFormValues(), action: 'accept', greKey: null })
    expect(apply(raw, ops)).toEqual({ action: 'accept' })
  })
})

describe('options that depend on others', () => {
  const path = (...rest: string[]) => ['firewall', 'ipv4', 'forward', 'filter', 'rule', '10', ...rest]
  const edit = (raw: object, change: Partial<ReturnType<typeof blankRuleFormValues>>) =>
    ruleFormToOps(path(), 'ipv4', raw, { ...readRule('ipv4', raw), ...change })

  it('drops the log options with the log, which VyOS needs for them', () => {
    expect(edit({ action: 'drop', log: {}, 'log-options': { level: 'info' } }, { log: false })).toEqual([
      { op: 'delete', path: path('log') },
      { op: 'delete', path: path('log-options') },
    ])
  })

  it('does not leave a timeout without its group', () => {
    const add = { 'source-address': { 'address-group': 'Y' }, 'destination-address': { 'address-group': 'Z', timeout: '1h' } }
    const raw = { action: 'drop', 'add-address-to-group': add }
    expect(edit(raw, { addDestinationTo: '', addDestinationFor: '' })).toEqual([
      { op: 'delete', path: path('add-address-to-group', 'destination-address') },
    ])
    expect(edit(raw, { addSourceTo: '', addDestinationTo: '', addDestinationFor: '' })).toEqual([
      { op: 'delete', path: path('add-address-to-group') },
    ])
  })

  it('drops synproxy with its action', () => {
    expect(edit({ action: 'synproxy', synproxy: { tcp: { mss: '1460' } } }, { action: 'drop' })).toEqual([
      { op: 'set', path: path('action'), value: 'drop' },
      { op: 'delete', path: path('synproxy') },
    ])
  })

  it('turns a GRE flag around and removes it', () => {
    const raw = { action: 'accept', protocol: 'gre', gre: { version: 'gre', flags: { key: { unset: {} } } } }
    expect(edit(raw, { greHasNoKey: false }).reduce(applyOp, { firewall: { ipv4: { forward: { filter: { rule: { '10': raw } } } } } })).toEqual({
      firewall: { ipv4: { forward: { filter: { rule: { '10': { ...raw, gre: { version: 'gre', flags: { key: {} } } } } } } } },
    })
    expect(edit(raw, { greHasNoKey: false, greHasKey: false })).toEqual([{ op: 'delete', path: path('gre', 'flags') }])
  })

  it('never sends the masked GRE key back', () => {
    const raw = { action: 'accept', gre: { key: MASK_PLACEHOLDER } }
    expect(edit(raw, { description: 'x' })).toEqual([{ op: 'set', path: path('description'), value: 'x' }])
  })

  it('knows what each ruleset can do', () => {
    const options = ['inboundInterface', 'ipsecIn', 'outboundInterface', 'ipsecOut', 'setMark', 'setTable', 'fqdn', 'remoteGroup', 'addSourceTo'] as const
    const can = (id: string, kind: RulesetRef['kind'] = 'base') => {
      const { actions, has } = ruleAbilities({ id, kind, family: 'ipv4' })
      return [actions.includes('synproxy'), options.filter(has)]
    }
    expect(can('input')).toEqual([true, ['inboundInterface', 'ipsecIn', 'fqdn', 'remoteGroup', 'addSourceTo']])
    expect(can('output')).toEqual([false, ['outboundInterface', 'ipsecOut', 'setMark', 'fqdn', 'remoteGroup', 'addSourceTo']])
    expect(can('input', 'custom')).toEqual([
      true,
      ['inboundInterface', 'ipsecIn', 'outboundInterface', 'ipsecOut', 'setMark', 'fqdn', 'remoteGroup', 'addSourceTo'],
    ])
    expect(can('input', 'policy')).toEqual([false, ['ipsecIn', 'ipsecOut', 'setMark', 'setTable']])
  })

  it('offloads only forwarded traffic', () => {
    const offloads = (ref: RulesetRef) => ruleAbilities(ref).actions.includes('offload')
    expect(offloads({ id: 'forward', kind: 'base', family: 'ipv6' })).toBe(true)
    expect(offloads({ id: 'X', kind: 'custom', family: 'ipv4' })).toBe(true)
    expect(offloads({ id: 'input', kind: 'base', family: 'ipv4' })).toBe(false)
    expect(offloads({ id: 'forward', kind: 'base', family: 'bridge' })).toBe(false)
    expect(offloads({ id: 'X', kind: 'custom', family: 'bridge' })).toBe(false)
  })

  it('knows what raw and bridge rules can do', () => {
    const special = ['notrack', 'reject', 'jump']
    const options = ['state', 'mark', 'inboundInterface', 'outboundInterface', 'setMark', 'setConnectionMark', 'fqdn', 'dynamicGroup', 'ipsecIn', 'macAddress'] as const
    const can = (family: RulesetRef['family'], kind: RulesetRef['kind'], id: string) => {
      const { actions, has } = ruleAbilities({ id, kind, family })
      return [special.filter((action) => actions.includes(action)), options.filter(has)]
    }
    expect(can('ipv4', 'raw', 'prerouting')).toEqual([special, ['inboundInterface', 'setMark', 'fqdn', 'ipsecIn', 'macAddress']])
    expect(can('ipv6', 'raw', 'prerouting')[1]).toContain('dynamicGroup')
    // VyOS has no place for the target of a jump there.
    expect(can('ipv4', 'raw', 'output')).toEqual([['notrack', 'reject'], ['outboundInterface', 'setMark', 'fqdn']])
    expect(can('bridge', 'base', 'forward')).toEqual([
      ['jump'],
      ['state', 'mark', 'inboundInterface', 'outboundInterface', 'setMark', 'setConnectionMark', 'macAddress'],
    ])
    expect(can('bridge', 'base', 'input')[1]).toEqual(['state', 'mark', 'inboundInterface', 'macAddress'])
    expect(can('bridge', 'base', 'prerouting')).toEqual([special, ['mark', 'inboundInterface', 'setMark', 'macAddress']])
    // A custom ruleset can have the name of a chain.
    expect(can('bridge', 'custom', 'input')).toEqual([
      ['jump'],
      ['state', 'mark', 'inboundInterface', 'outboundInterface', 'macAddress'],
    ])
  })
})

describe('bridge rules', () => {
  const raw = {
    action: 'drop',
    'ethernet-type': '802.1q',
    vlan: { id: '10' },
    icmp: { type: '3' },
    icmpv6: { 'type-name': 'echo-request' },
    'hop-limit': { lt: '5' },
    set: { ttl: '1', 'hop-limit': '2' },
    source: { group: { 'ipv4-address-group': 'A', 'ipv6-network-group': 'N' } },
  }
  const path = ['firewall', 'bridge', 'forward', 'filter', 'rule', '10']

  it('have fields for both versions of IP', () => {
    const values = readRule('bridge', raw)
    expect(values).toMatchObject({
      vlanId: '10',
      icmpType: '3',
      icmpv6TypeName: 'echo-request',
      hopLimitBelow: '5',
      setTtl: '1',
      setHopLimit: '2',
      source: { addressGroup: 'A', ipv6NetworkGroup: 'N' },
    })
    expect(hasOtherRuleConditions({ family: 'bridge', raw })).toBe(false)
    expect(ruleFormToOps(path, 'bridge', raw, values)).toEqual([])
    expect(ruleFormToOps(path, 'bridge', undefined, values)).toHaveLength(10)
  })

  it('lose nodes that would be left empty', () => {
    const values = readRule('bridge', raw)
    const source = { ...values.source, addressGroup: '', ipv6NetworkGroup: '' }
    expect(ruleFormToOps(path, 'bridge', raw, { ...values, vlanId: '', source })).toEqual([
      { op: 'delete', path: [...path, 'source'] },
      { op: 'delete', path: [...path, 'vlan'] },
    ])
  })

  it.each([
    [{}, undefined],
    [{ source: { address: '192.0.2.1' }, ttlEqual: '1', dscp: ['4'], icmpType: '8' }, undefined],
    [{ source: { address: '!2001:db8::/32' }, hopLimitEqual: '1', icmpv6Type: '1' }, undefined],
    [{ source: { ipv6AddressGroup: 'A' }, dscp: ['4'] }, undefined],
    [{ source: { address: '2001:db8::1' }, dscp: ['4'] }, /^VyOS only knows the DSCP/],
    [{ source: { address: '2001:db8::1' }, destination: { address: '192.0.2.1' } }, /either IPv4 or IPv6/],
    [{ source: { ipv6AddressGroup: 'A' }, destination: { networkGroup: 'N' } }, /either IPv4 or IPv6/],
    [{ ethernetType: 'ipv6', ttlEqual: '1' }, /either IPv4 or IPv6/],
    [{ icmpType: '8', icmpv6Type: '1' }, /either IPv4 or IPv6/],
    [{ ethernetType: 'arp', source: { address: '192.0.2.1' } }, /^ARP has no/],
    [{ icmpv6TypeName: 'echo-request', dscp: ['4'] }, /^VyOS only knows the DSCP/],
    [{ icmpv6Type: '1', packetLengthExclude: ['64'] }, /^VyOS only knows the DSCP/],
    [{ icmpv6Type: '1', setDscp: '4' }, /^VyOS only knows the DSCP/],
    [{ icmpv6Type: '1', setTtl: '4' }, /^VyOS only knows the DSCP/],
    [{ icmpv6Type: '1', setHopLimit: '4' }, undefined],
    [{ icmpv6Type: '1', source: { address: '192.0.2.1' } }, undefined],
    [{ icmpv6Type: '1', source: { address: '192.0.2.1' }, dscp: ['4'], setTtl: '4' }, undefined],
    [{ icmpv6Type: '1', source: { ipv6AddressGroup: 'A' }, dscp: ['4'], setDscp: '4' }, undefined],
    [{ icmpType: '8', setHopLimit: '4' }, /^Only IPv6 packets have a hop limit/],
    [{ icmpType: '8', setHopLimit: '4', source: { address: '2001:db8::1' } }, undefined],
    [{ icmpType: '8', dscp: ['4'], setTtl: '4' }, undefined],
    [{ vlanEthernetType: 'ipv6', setTtl: '4' }, /^VyOS only knows the DSCP/],
    [{ vlanEthernetType: 'ipv6', setDscp: '4' }, /^VyOS only knows the DSCP/],
    [{ vlanEthernetType: 'ipv6', setHopLimit: '4' }, undefined],
    [{ ethernetType: '802.1q', vlanEthernetType: 'ipv6', dscp: ['4'] }, undefined],
    [{ vlanEthernetType: 'ipv4', setHopLimit: '4' }, /^Only IPv6 packets have a hop limit/],
    [{ vlanEthernetType: 'ipv4', setTtl: '4', setDscp: '4' }, undefined],
    [{ vlanEthernetType: '!ipv6', setTtl: '4' }, undefined],
    [{ vlanEthernetType: 'arp', setTtl: '4' }, /^ARP has no/],
    [{ vlanEthernetType: 'arp', setDscp: '4' }, /^ARP has no/],
    [{ vlanEthernetType: 'arp', setHopLimit: '4' }, /^ARP has no/],
    [{ vlanEthernetType: 'arp', setMark: '4' }, undefined],
    [{ ethernetType: '802.1q', vlanEthernetType: 'ipv4', source: { ipv6AddressGroup: 'A' }, setDscp: '4' }, /either IPv4 or IPv6/],
    [{ ethernetType: '!ipv4', vlanId: '5' }, undefined],
    [{ ethernetType: '!802.1q', vlanId: '5' }, undefined],
    [{ vlanId: '5' }, undefined],
    [{ vlanId: '5', source: { macAddress: '00:11:22:33:44:55' } }, undefined],
    [{ vlanId: '5', source: { address: '192.0.2.1' } }, /^Choose 802.1q/],
    [{ vlanId: '5', ethernetType: 'ipv4' }, /^Choose 802.1q/],
    [{ vlanId: '5', ethernetType: '802.1q', source: { address: '192.0.2.1' } }, undefined],
  ])('that VyOS cannot load are recognized: %j', (values, problem) => {
    const blank = blankRuleFormValues()
    const found = bridgeConflict({
      ...blank,
      ...values,
      source: { ...blank.source, ...('source' in values && values.source) },
      destination: { ...blank.destination, ...('destination' in values && values.destination) },
    })
    if (problem) expect(found).toMatch(problem)
    else expect(found).toBeUndefined()
  })
})

describe('the target of an offload rule', () => {
  const path = ['rule']
  const edit = (raw: object, action: string) =>
    ruleFormToOps(path, 'ipv4', raw, { ...readRule('ipv4', raw), action, offloadTarget: 'F' })

  it('goes with the action', () => {
    expect(edit({ action: 'offload', 'offload-target': 'F' }, 'accept')).toEqual([
      { op: 'set', path: ['rule', 'action'], value: 'accept' },
      { op: 'delete', path: ['rule', 'offload-target'] },
    ])
    expect(edit({ action: 'accept' }, 'accept')).toEqual([])
  })

  it('stays where VyOS ignores it', () => {
    expect(edit({ action: 'accept', 'offload-target': 'F' }, 'accept')).toEqual([])
  })
})

describe('weekdaysOf', () => {
  it.each([
    ['', []],
    ['Monday,Sunday', ['Monday', 'Sunday']],
    ['mon, 0,SAT', ['Monday', 'Sunday', 'Saturday']],
    ['!sun,Mon', ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']],
    ['someday', ['someday']],
  ])('reads %s', (value, days) => {
    expect(weekdaysOf(value)).toEqual(days)
  })
})

import { describe, expect, it } from 'vitest'
import { blankGlobalOptions, globalOptionsToOps, parseGlobalOptions } from './firewallGlobalOptions'
import {
  blankGroupValues,
  groupNameError,
  groupToOps,
  includeError,
  intervalError,
  memberError,
  urlError,
} from './firewallGroupForm'
import { parseRulesets, parseZones, type RulesetRef } from './firewallParse'
import {
  conntrackProblems,
  describeDefault,
  guardsRouter,
  rulesetSettings,
  rulesetToOps,
  rulesetUsers,
  targetProblems,
  untrackedStates,
} from './firewallRulesetForm'
import type { GroupType, ZoneSettings } from './firewallTypes'
import { blankZone, zoneDeleteWarning, zoneToOps } from './firewallZoneForm'

const zone = (...path: string[]) => ['firewall', 'zone', 'LAN', ...path]

describe('zoneToOps', () => {
  const FIREWALL = {
    zone: {
      LAN: {
        member: { interface: ['eth1', 'eth2'], vrf: 'red' },
        'default-action': 'drop',
        'intra-zone-filtering': { action: 'drop' },
        from: { WAN: { firewall: { name: 'V4', 'ipv6-name': 'V6' } }, DMZ: { firewall: { name: 'D4' } } },
      },
    },
  }
  const [saved] = parseZones(FIREWALL)
  const edit = (values: Partial<ZoneSettings>) => zoneToOps('LAN', saved, { ...saved, ...values }, saved.oldMemberPath)

  it('creates a zone in one go', () => {
    const values = { ...blankZone, interfaces: ['eth1'], from: [{ zone: 'WAN', name: '', ipv6Name: 'V6' }] }
    expect(zoneToOps('LAN', undefined, values, false)).toEqual([
      { op: 'set', path: zone('member', 'interface'), value: 'eth1', additive: true },
      { op: 'set', path: zone('default-action'), value: 'drop' },
      { op: 'set', path: zone('from', 'WAN', 'firewall', 'ipv6-name'), value: 'V6' },
    ])
  })

  it('creates a local zone', () => {
    expect(zoneToOps('LAN', undefined, { ...blankZone, localZone: true, defaultAction: '' }, false)).toEqual([
      { op: 'set', path: zone('local-zone') },
    ])
  })

  it('queues nothing without a change', () => {
    expect(edit({})).toEqual([])
  })

  it('keeps the IPv6 ruleset when the IPv4 one is removed', () => {
    expect(edit({ from: [{ ...saved.from[1], name: '' }, saved.from[0]] })).toEqual([
      { op: 'delete', path: zone('from', 'WAN', 'firewall', 'name') },
    ])
  })

  it('deletes the whole entry with its last ruleset', () => {
    const removed = [{ op: 'delete', path: zone('from', 'DMZ') }]
    expect(edit({ from: [{ ...saved.from[0], name: '' }, saved.from[1]] })).toEqual(removed)
    expect(edit({ from: [saved.from[1]] })).toEqual(removed)
  })

  it('changes and unsets the other settings', () => {
    expect(edit({ interfaces: ['eth2', 'eth3'], defaultAction: '', defaultLog: true, description: 'x' })).toEqual([
      { op: 'set', path: zone('description'), value: 'x' },
      { op: 'set', path: zone('member', 'interface'), value: 'eth3', additive: true },
      { op: 'delete', path: zone('member', 'interface'), value: 'eth1' },
      { op: 'delete', path: zone('default-action') },
      { op: 'set', path: zone('default-log') },
    ])
  })

  it('uses the member path of older VyOS versions if the router does', () => {
    const [old] = parseZones({ zone: { LAN: { interface: ['eth1', 'eth2'] } } })
    expect(zoneToOps('LAN', old, { ...old, interfaces: ['eth2'] }, old.oldMemberPath)).toEqual([
      { op: 'delete', path: zone('interface'), value: 'eth1' },
    ])
  })
})

describe('zoneDeleteWarning', () => {
  it('names the zones that refer to it, and the end of the local zone', () => {
    const zones = parseZones({
      zone: { LAN: { from: { WAN: {} } }, WAN: {}, ROUTER: { 'local-zone': {}, from: { WAN: {} } } },
    })
    const warning = (name: string) => zoneDeleteWarning(zones.find((z) => z.name === name)!, zones)
    expect(warning('LAN')).toBeUndefined()
    expect(warning('WAN')).toMatch(/commit fails while .* from WAN: LAN, ROUTER\.$/)
    expect(warning('ROUTER')).toMatch(/no longer filter/)
  })
})

describe('rulesetToOps', () => {
  const ref: RulesetRef = { id: 'X', kind: 'custom', family: 'ipv6' }
  const path = (...rest: string[]) => ['firewall', 'ipv6', 'name', 'X', ...rest]
  const [ruleset] = parseRulesets({ ipv6: { name: { X: { 'default-action': 'jump', 'default-jump-target': 'Y' } } } })
  const saved = rulesetSettings(ruleset)

  it('creates a ruleset', () => {
    expect(rulesetToOps(ref, undefined, { ...rulesetSettings(undefined), defaultAction: 'drop' })).toEqual([
      { op: 'set', path: path('default-action'), value: 'drop' },
    ])
  })

  it('keeps the default jump target as long as the default action is jump', () => {
    expect(rulesetToOps(ref, saved, { ...saved, description: 'x' })).toEqual([
      { op: 'set', path: path('description'), value: 'x' },
    ])
    expect(rulesetToOps(ref, saved, { ...saved, defaultAction: '' })).toEqual([
      { op: 'delete', path: path('default-action') },
      { op: 'delete', path: path('default-jump-target') },
    ])
  })
})

describe('describeDefault', () => {
  it('says where a jump leads and what is logged', () => {
    const rulesets = parseRulesets({
      ipv4: {
        input: { filter: { 'default-log': {} } },
        name: { X: {}, Y: { 'default-action': 'jump', 'default-jump-target': 'X', 'default-log': {} } },
      },
    })
    expect(rulesets.map(describeDefault)).toEqual(['accept, logged', 'drop', 'jump to X, logged'])
  })
})

describe('guardsRouter', () => {
  const jump = (target: string) => ({ rule: { '10': { action: 'jump', 'jump-target': target } } })
  const firewall = {
    zone: {
      LAN: { from: { LOCAL: { firewall: { name: 'REPLIES' } }, WAN: { firewall: { name: 'THROUGH' } } } },
      WAN: { 'default-firewall': { name: 'REST' } },
      LOCAL: { 'local-zone': {}, from: { LAN: { firewall: { name: 'REQUESTS', 'ipv6-name': 'SIX' } } } },
    },
    ipv4: {
      input: { filter: jump('A') },
      forward: { filter: jump('THROUGH') },
      name: { A: { 'default-action': 'jump', 'default-jump-target': 'B' }, B: jump('A'), THROUGH: {} },
    },
  }
  const guards = (id: string, kind: RulesetRef['kind'] = 'custom', family: RulesetRef['family'] = 'ipv4') =>
    guardsRouter(firewall, { id, kind, family })

  it('finds what the traffic of the router passes', () => {
    expect(['input', 'output', 'forward'].map((id) => guards(id, 'base'))).toEqual([true, true, false])
    expect(['A', 'B', 'REPLIES', 'REQUESTS', 'REST'].map((id) => guards(id))).toEqual([true, true, true, true, true])
    expect([guards('THROUGH'), guards('SIX'), guards('SIX', 'custom', 'ipv6')]).toEqual([false, false, true])
    expect(guardsRouter(undefined, { id: 'X', kind: 'custom', family: 'ipv4' })).toBe(false)
  })

  it('knows that raw and bridge rulesets come before the input ruleset', () => {
    expect([guards('prerouting', 'raw'), guards('output', 'raw')]).toEqual([true, true])
    expect(['forward', 'input', 'output', 'prerouting'].map((id) => guards(id, 'base', 'bridge'))).toEqual([false, true, true, true])
    const others = {
      zone: firewall.zone,
      ipv4: { prerouting: { raw: jump('EARLY') } },
      bridge: { prerouting: { filter: jump('EARLY') }, forward: { filter: jump('PORTS') }, name: {} },
    }
    const guardsIn = (id: string, family: RulesetRef['family']) => guardsRouter(others, { id, kind: 'custom', family })
    expect([guardsIn('EARLY', 'ipv4'), guardsIn('EARLY', 'bridge'), guardsIn('PORTS', 'bridge')]).toEqual([true, true, false])
    // Zones have no bridge rulesets.
    expect(guardsIn('REQUESTS', 'bridge')).toBe(false)
  })
})

describe('targetProblems', () => {
  const jump = (target: string, rest = {}) => ({ rule: { '10': { action: 'jump', 'jump-target': target, ...rest } } })
  const custom = (family: RulesetRef['family'], id = 'X') => ({ id, kind: 'custom', family }) as const

  it('names rulesets and flowtables that do not exist', () => {
    const firewall = {
      flowtable: { FAST: {} },
      ipv4: {
        name: { X: {}, Y: { 'default-action': 'jump', 'default-jump-target': 'GONE' } },
        forward: {
          filter: {
            rule: {
              '5': { action: 'offload', 'offload-target': 'FAST' },
              '6': { action: 'offload', 'offload-target': 'SLOW' },
              '10': { action: 'jump', 'jump-target': 'X' },
              '20': { action: 'jump', 'jump-target': 'GONE' },
            },
          },
        },
      },
    }
    expect(targetProblems(firewall, { id: 'forward', kind: 'base', family: 'ipv4' })).toEqual([
      "Rule 6 uses the flowtable SLOW, which doesn't exist.",
      "Rule 20 jumps to the ruleset GONE, which doesn't exist.",
    ])
    expect(targetProblems(firewall, custom('ipv4', 'Y'))).toEqual([
      "The default action jumps to the ruleset GONE, which doesn't exist.",
    ])
  })

  it('allows reject as the default of a bridge ruleset only where bridges can', () => {
    const problems = (chain: string, rest = {}) =>
      targetProblems({ bridge: { [chain]: { filter: jump('X', rest) }, name: { X: { 'default-action': 'reject' } } } }, custom('bridge'))
    expect(problems('input')).toEqual([])
    expect(problems('prerouting')).toEqual([])
    expect(problems('forward')).toEqual([expect.stringMatching(/reject isn't possible .* forward\. Use drop/)])
    expect(problems('forward', { disable: {} })).toEqual([])
  })

  it('allows offloading only for forwarded traffic', () => {
    const X = { rule: { '7': { action: 'offload', 'offload-target': 'F' } } }
    const problems = (firewall: object, ipv4: object) =>
      targetProblems({ flowtable: { F: {} }, ipv4: { name: { X }, ...ipv4 }, ...firewall }, custom('ipv4'))
    expect(problems({}, { forward: { filter: jump('X') } })).toEqual([])
    expect(problems({}, { input: { filter: jump('X') } })).toEqual([expect.stringMatching(/\(rule 7\).* from input\.$/)])
    expect(problems({}, { input: { filter: jump('X', { disable: {} }) } })).toEqual([])
    const zone = { LAN: { from: { LOCAL: { firewall: { name: 'X' } } } }, LOCAL: { 'local-zone': {} } }
    expect(problems({ zone }, {})).toEqual([expect.stringMatching(/from the local zone\.$/)])
  })
})

describe('untrackedStates', () => {
  it('finds rulesets with states that raw rules lead to', () => {
    const rule = (raw: object) => ({ rule: { '1': raw } })
    const firewall = {
      ipv4: {
        prerouting: { raw: rule({ 'jump-target': 'A' }) },
        name: { A: rule({ 'jump-target': 'B' }), B: rule({ state: 'invalid' }), C: rule({ state: 'new' }) },
      },
    }
    expect(untrackedStates(firewall, { id: 'prerouting', kind: 'raw', family: 'ipv4' })).toEqual(['B'])
    expect(untrackedStates(firewall, { id: 'input', kind: 'base', family: 'ipv4' })).toEqual([])
  })
})

describe('conntrackProblems', () => {
  const stateful = { rule: { '10': { state: 'new' }, '20': {} } }
  const problems = (firewall: object, id: string) => conntrackProblems(firewall, { id, kind: 'base', family: 'ipv4' })

  it('names the rules that need tracking', () => {
    const both = { ipv4: { input: { filter: stateful }, output: { filter: { 'disable-conntrack': {} } } } }
    expect(problems(both, 'input')).toEqual([expect.stringMatching(/^Rules of input .* \(10\), .* in output\./)])
    expect(problems(both, 'output')).toHaveLength(1)
    expect(problems({ ipv4: { forward: { filter: { ...stateful, 'disable-conntrack': {} } } } }, 'forward')).toHaveLength(1)
  })

  it('is fine with what VyOS accepts', () => {
    expect(problems({ ipv4: { forward: { filter: stateful }, output: { filter: { 'disable-conntrack': {} } } } }, 'forward')).toEqual([])
    expect(problems({ ipv4: { input: { filter: stateful } }, ipv6: { input: { filter: { 'disable-conntrack': {} } } } }, 'input')).toEqual([])
  })
})

describe('rulesetUsers', () => {
  const firewall = {
    zone: {
      LAN: {
        from: { WAN: { firewall: { name: 'X' } }, DMZ: { firewall: { 'ipv6-name': 'X' } } },
        'default-firewall': { name: 'X' },
        'intra-zone-filtering': { firewall: { name: 'X' } },
      },
    },
    ipv4: {
      input: { filter: { rule: { '10': { action: 'jump', 'jump-target': 'X' }, '20': { action: 'drop' } } } },
      prerouting: { raw: { rule: { '5': { action: 'jump', 'jump-target': 'X' } } } },
      name: { X: { rule: { '1': { 'jump-target': 'X' } } }, Y: { 'default-jump-target': 'X' } },
    },
  }

  it('finds everything that uses a ruleset of this family', () => {
    expect(rulesetUsers(firewall, { id: 'X', kind: 'custom', family: 'ipv4' })).toEqual([
      'zone LAN for traffic from WAN',
      'zone LAN by default',
      'zone LAN for traffic within it',
      'rule 10 of input',
      'the default action of Y',
      'rule 5 of prerouting raw',
    ])
    expect(rulesetUsers(firewall, { id: 'X', kind: 'custom', family: 'ipv6' })).toEqual([
      'zone LAN for traffic from DMZ',
    ])
    expect(rulesetUsers(undefined, { id: 'X', kind: 'custom', family: 'ipv6' })).toEqual([])
    const bridge = { forward: { filter: { rule: { '10': { 'jump-target': 'X' } } } } }
    expect(rulesetUsers({ ...firewall, bridge }, { id: 'X', kind: 'custom', family: 'bridge' })).toEqual(['rule 10 of forward'])
  })
})

describe('groupToOps', () => {
  it('sets, changes and deletes only what differs', () => {
    const path = ['firewall', 'group', 'ipv6-network-group', 'NETS']
    const before = { ...blankGroupValues(), description: 'old', members: ['2001:db8:1::/48', '2001:db8:2::/48'] }
    const members = ['2001:db8::/32']
    expect(groupToOps('ipv6-network-group', 'NETS', undefined, { ...blankGroupValues(), members })).toEqual([
      { op: 'set', path: [...path, 'network'], value: '2001:db8::/32', additive: true },
    ])
    expect(groupToOps('ipv6-network-group', 'NETS', before, { ...before, description: '', members: ['2001:db8:2::/48'] })).toEqual([
      { op: 'delete', path: [...path, 'description'] },
      { op: 'delete', path: [...path, 'network'], value: '2001:db8:1::/48' },
    ])
  })

  it('leaves out what another type had in the form', () => {
    const values = { ...blankGroupValues(), members: ['x'], includes: ['A'], url: 'https://example.com/a', interval: '4h' }
    expect(groupToOps('dynamic-address-group', 'D', undefined, values)).toEqual([
      { op: 'set', path: ['firewall', 'group', 'dynamic-group', 'address-group', 'D'] },
    ])
    expect(groupToOps('remote-group', 'R', undefined, values)).toEqual([
      { op: 'set', path: ['firewall', 'group', 'remote-group', 'R', 'url'], value: 'https://example.com/a' },
      { op: 'set', path: ['firewall', 'group', 'remote-group', 'R', 'interval'], value: '4h' },
    ])
    expect(groupToOps('domain-group', 'N', undefined, values)).toHaveLength(1)
    expect(groupToOps('port-group', 'P', undefined, values)[1]).toEqual({
      op: 'set',
      path: ['firewall', 'group', 'port-group', 'P', 'include'],
      value: 'A',
      additive: true,
    })
  })
})

describe('what remote and nested groups need', () => {
  it('finds groups that would include themselves', () => {
    const groups = [
      { name: 'A', includes: ['B'] },
      { name: 'B', includes: ['C'] },
      { name: 'C', includes: [] },
      { name: 'D', includes: ['B', 'C'] },
    ]
    expect(includeError('C', 'C', groups)).toBe('It would include itself.')
    expect(includeError('C', 'A', groups)).toBe('It would include itself.')
    expect(includeError('A', 'NONE', groups)).toMatch(/no such group/)
    // Twice is fine, and a circle of others must not hang.
    expect(includeError('A', 'D', groups)).toBeUndefined()
    expect(includeError('X', 'Y', [{ name: 'Y', includes: ['Z'] }, { name: 'Z', includes: ['Y'] }])).toBeUndefined()
  })

  it('checks the address and the interval of a list', () => {
    for (const url of ['', 'https://example.com/a?b=c&d=e', 'http://bob:p%40ss@example.com/a', 'http://[2001:db8::1]/a']) {
      expect(urlError(url)).toBeUndefined()
    }
    for (const url of ['ftp://example.com/a', 'example.com', "https://example.com/a'b", 'https://••••••••@example.com/a']) {
      expect(urlError(url)).toBeTypeOf('string')
    }
    for (const interval of ['', '60', '4h', '1h30m', '4w']) expect(intervalError(interval)).toBeUndefined()
    for (const interval of ['59', '30s', '5w', '4 h', '1x', 'h']) expect(intervalError(interval)).toBeTypeOf('string')
  })
})

describe('memberError', () => {
  it.each<[GroupType, string[], string[]]>([
    ['address-group', ['192.0.2.1', '192.0.2.1-192.0.2.9'], ['192.0.2.0/24', '2001:db8::1', 'x']],
    ['ipv6-address-group', ['2001:db8::1', '2001:db8::1-2001:db8::9'], ['2001:db8::/32', '192.0.2.1', '2001:db8::1-']],
    ['network-group', ['192.0.2.0/24'], ['192.0.2.1', '192.0.2.1/24', '2001:db8::/32']],
    ['ipv6-network-group', ['2001:db8::/32'], ['2001:db8::1', '192.0.2.0/24']],
    ['port-group', ['http', '443', '5000-5010'], ['0', '70000', '20-10']],
    ['mac-group', ['00:11:22:33:44:55'], ['00:11:22']],
    ['domain-group', ['example.com'], ['a b']],
    ['interface-group', ['eth1', 'eth1*'], ['eth 1']],
  ])('checks the members of a %s', (type, valid, invalid) => {
    expect(valid.map((value) => memberError(type, value))).toEqual(valid.map(() => undefined))
    for (const value of invalid) expect(memberError(type, value)).toBeTypeOf('string')
  })

  it('knows the names VyOS rejects', () => {
    expect(groupNameError('address-group', '_a.b')).toBeUndefined()
    expect(groupNameError('address-group', 'a b')).toBeTypeOf('string')
    expect(groupNameError('remote-group', 'a+b')).toBeTypeOf('string')
    expect(groupNameError('dynamic-address-group', '-a')).toBeUndefined()
    expect(groupNameError('dynamic-ipv6-address-group', '-a')).toBeTypeOf('string')
    expect(groupNameError('domain-group', '1a')).toMatch(/not starting with a digit/)
  })
})

describe('global options', () => {
  it('sets, unsets and keeps options', () => {
    const saved = parseGlobalOptions({
      'global-options': { 'all-ping': 'enable', 'state-policy': { invalid: { action: 'drop', log: {} } }, timeout: {} },
    })
    expect(saved).toEqual({ ...blankGlobalOptions, hasMaxmindKey: false, allPing: 'enable', invalidAction: 'drop', invalidLog: true })
    expect(globalOptionsToOps(saved, { ...saved, allPing: '', synCookies: 'disable', establishedAction: 'accept' })).toEqual([
      { op: 'delete', path: ['firewall', 'global-options', 'all-ping'] },
      { op: 'set', path: ['firewall', 'global-options', 'syn-cookies'], value: 'disable' },
      { op: 'set', path: ['firewall', 'global-options', 'state-policy', 'established', 'action'], value: 'accept' },
    ])
  })

  it('deletes the offload node, which VyOS rejects without its flowtable', () => {
    const saved = parseGlobalOptions({ 'global-options': { 'state-policy': { offload: { 'offload-target': 'FT' } } } })
    expect(globalOptionsToOps(saved, { ...saved, offloadTarget: '' })).toEqual([
      { op: 'delete', path: ['firewall', 'global-options', 'state-policy', 'offload'] },
    ])
  })
})

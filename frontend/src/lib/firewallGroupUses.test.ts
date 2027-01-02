import { describe, expect, it } from 'vitest'
import { missingGroupProblems, parseFirewallGroupUses } from './firewallGroupUses'

const usersOf = (config: unknown, type: string, group: string) =>
  parseFirewallGroupUses(config)
    .filter((use) => use.type === type && use.group === group)
    .map((use) => use.user)

const rule = (number: string, content: object) => ({ rule: { [number]: content } })
const from = (groups: object) => ({ source: { group: groups } })

describe('parseFirewallGroupUses', () => {
  it('finds the rules of all kinds and the groups that include it', () => {
    const uses = from({ 'address-group': 'A' })
    const config = {
      firewall: {
        group: { 'address-group': { B: { include: ['A', 'C'] } } },
        ipv4: { forward: { filter: rule('10', uses) }, prerouting: { raw: rule('5', uses) }, name: { X: rule('20', uses) } },
        bridge: { forward: { filter: rule('30', from({ 'ipv4-address-group': 'A' })) } },
      },
      nat: { source: rule('10', uses), destination: rule('20', { destination: { group: { 'address-group': 'A' } } }) },
      policy: { route: { PBR: rule('10', uses) } },
      'load-balancing': { wan: rule('10', uses) },
      system: { conntrack: { ignore: { ipv4: rule('10', uses) } } },
    }
    expect(usersOf(config, 'address-group', 'A')).toEqual([
      'group B',
      'IPv4 rule 10 of forward',
      'IPv4 rule 20 of X',
      'IPv4 rule 5 of prerouting raw',
      'bridge rule 30 of forward',
      'source NAT rule 10',
      'destination NAT rule 20',
      'rule 10 of policy route PBR',
      'WAN rule 10',
      'IPv4 conntrack ignore rule 10',
    ])
  })

  // It took 5 seconds when each use was compared with all others.
  it('copes with thousands of rules, and names each use once', () => {
    const uses = { ...from({ 'address-group': 'A', 'port-group': 'P' }), destination: { group: { 'address-group': 'A' } } }
    const rules = { rule: Object.fromEntries(Array.from({ length: 10_000 }, (_, i) => [String(i + 1), uses])) }
    const start = performance.now()
    const found = parseFirewallGroupUses({ firewall: { ipv4: { forward: { filter: rules } } } })
    expect(performance.now() - start).toBeLessThan(2000)
    expect(found).toHaveLength(20_000)
  })

  it('keeps the groups of both families apart', () => {
    const uses = from({ 'address-group': 'A', 'port-group': 'P' })
    const config = {
      firewall: { ipv6: { name: { X: rule('10', uses) } } },
      nat66: { source: rule('10', uses) },
      policy: { route6: { PBR: rule('10', uses) } },
    }
    const users = ['IPv6 rule 10 of X', 'source NAT66 rule 10', 'rule 10 of policy route6 PBR']
    expect(usersOf(config, 'ipv6-address-group', 'A')).toEqual(users)
    expect(usersOf(config, 'port-group', 'P')).toEqual(users)
    expect(usersOf(config, 'address-group', 'A')).toEqual([])
  })

  it('finds remote and dynamic groups, and what fills them', () => {
    const rules = {
      ...rule('10', {
        ...from({ 'dynamic-address-group': 'D' }),
        destination: { group: { 'remote-group': '!R' } },
        'add-address-to-group': { 'source-address': { 'address-group': 'D' }, 'destination-address': { 'address-group': 'E' } },
      }),
    }
    const uses = parseFirewallGroupUses({ firewall: { ipv4: { name: { X: rules } }, ipv6: { name: { Y: rules } } } })
    expect(uses.filter(({ user }) => user === 'IPv6 rule 10 of Y')).toEqual([
      { type: 'dynamic-ipv6-address-group', group: 'D', user: 'IPv6 rule 10 of Y' },
      { type: 'dynamic-ipv6-address-group', group: 'D', user: 'IPv6 rule 10 of Y', fills: true },
      { type: 'remote-group', group: 'R', user: 'IPv6 rule 10 of Y' },
      { type: 'dynamic-ipv6-address-group', group: 'E', user: 'IPv6 rule 10 of Y', fills: true },
    ])
    expect(uses.filter(({ type }) => type === 'dynamic-address-group')).toHaveLength(3)
  })

  it('names the groups that a ruleset uses but that do not exist', () => {
    const firewall = {
      group: { 'address-group': { A: {} }, 'dynamic-group': { 'address-group': { D: {} } } },
      ipv4: {
        name: {
          X: rule('10', { ...from({ 'address-group': 'A', 'dynamic-address-group': 'D' }), destination: { group: { 'remote-group': 'R' } } }),
          Y: rule('10', from({ 'address-group': 'OTHER' })),
        },
      },
    }
    expect(missingGroupProblems(firewall, { family: 'ipv4', kind: 'custom', id: 'X' })).toEqual([
      "IPv4 rule 10 of X uses the remote group R, which doesn't exist.",
    ])
    expect(missingGroupProblems(firewall, { family: 'ipv6', kind: 'base', id: 'input' })).toEqual([])
  })

  it('finds excluded and interface groups, and lists a rule once', () => {
    const config = {
      firewall: {
        ipv4: {
          input: {
            filter: rule('10', {
              source: { group: { 'port-group': '!P' } },
              destination: { group: { 'port-group': 'P' } },
              'inbound-interface': { group: 'LAN' },
            }),
          },
        },
      },
    }
    expect(usersOf(config, 'port-group', 'P')).toEqual(['IPv4 rule 10 of input'])
    expect(usersOf(config, 'interface-group', 'LAN')).toEqual(['IPv4 rule 10 of input'])
  })
})

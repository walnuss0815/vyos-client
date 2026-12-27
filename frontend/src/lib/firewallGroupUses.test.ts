import { describe, expect, it } from 'vitest'
import { parseFirewallGroupUses } from './firewallGroupUses'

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

import { asArray, asString, child, childEntries } from './configTree'
import { groupPath, rulesetPath, type RulesetRef } from './firewallParse'
import { FAMILY_LABELS, GROUP_TYPE_LABELS, GROUP_TYPES, type GroupType } from './firewallTypes'
import { get } from './queuedRows'

export interface FirewallGroupUse {
  type: GroupType
  group: string
  /** Such as "source NAT rule 10". */
  user: string
  /** Whether it adds addresses to the group, instead of matching them. */
  fills?: true
}

// Both spellings exist: with the family of the rule, or named in a bridge rule.
const GROUP_LEAVES: Record<string, { ipv4: GroupType; ipv6: GroupType }> = {
  'address-group': { ipv4: 'address-group', ipv6: 'ipv6-address-group' },
  'network-group': { ipv4: 'network-group', ipv6: 'ipv6-network-group' },
  'ipv4-address-group': { ipv4: 'address-group', ipv6: 'address-group' },
  'ipv6-address-group': { ipv4: 'ipv6-address-group', ipv6: 'ipv6-address-group' },
  'ipv4-network-group': { ipv4: 'network-group', ipv6: 'network-group' },
  'ipv6-network-group': { ipv4: 'ipv6-network-group', ipv6: 'ipv6-network-group' },
  'port-group': { ipv4: 'port-group', ipv6: 'port-group' },
  'mac-group': { ipv4: 'mac-group', ipv6: 'mac-group' },
  'domain-group': { ipv4: 'domain-group', ipv6: 'domain-group' },
  'remote-group': { ipv4: 'remote-group', ipv6: 'remote-group' },
  'dynamic-address-group': { ipv4: 'dynamic-address-group', ipv6: 'dynamic-ipv6-address-group' },
}

/** How messages call the ruleset at `firewall <family> <chain> <key>`. */
export const rulesetName = (chain: string, key: string) =>
  chain === 'name' ? key : [chain, key].filter((part) => part !== 'filter').join(' ')

/** Why VyOS would reject the rules of a ruleset: they use groups that don't
 * exist. */
export function missingGroupProblems(firewall: unknown, ref: RulesetRef): string[] {
  const path = rulesetPath(ref)
  const only = path.reduceRight<unknown>((node, key) => ({ [key]: node }), get({ firewall }, path))
  const problems = parseFirewallGroupUses(only)
    .filter(({ type, group }) => get({ firewall }, groupPath(type, group)) === undefined)
    .map(({ type, group, user }) => `${user} uses the ${GROUP_TYPE_LABELS[type]} ${group}, which doesn't exist.`)
  // A rule can both fill and match a group.
  return [...new Set(problems)]
}

/** Everything that uses a firewall group. VyOS rejects the commit if the
 * group is missing then. `config` has the parts of the configuration by name,
 * such as `nat`. */
export function parseFirewallGroupUses(config: unknown): FirewallGroupUse[] {
  const uses: FirewallGroupUse[] = []
  const at = (...path: string[]) => path.reduce(child, config)

  function add(type: GroupType, value: unknown, user: string, fills?: true) {
    // "!" matches everything but the group.
    const group = asString(value)?.replace(/^!/, '')
    const isListed = uses.some((use) => use.type === type && use.group === group && use.user === user && use.fills === fills)
    if (group && !isListed) uses.push({ type, group, user, ...(fills && { fills }) })
  }

  function addRules(node: unknown, family: 'ipv4' | 'ipv6', userOf: (number: string) => string) {
    for (const [number, rule] of childEntries(node, 'rule')) {
      const user = userOf(number)
      for (const side of ['source', 'destination']) {
        const groups = child(child(rule, side), 'group')
        for (const [leaf, types] of Object.entries(GROUP_LEAVES)) add(types[family], child(groups, leaf), user)
        const filled = child(child(rule, 'add-address-to-group'), `${side}-address`)
        add(GROUP_LEAVES['dynamic-address-group'][family], child(filled, 'address-group'), user, true)
      }
      for (const side of ['inbound-interface', 'outbound-interface']) {
        add('interface-group', child(child(rule, side), 'group'), user)
      }
    }
  }

  for (const type of GROUP_TYPES) {
    for (const [name, group] of childEntries(at('firewall', 'group'), type)) {
      for (const included of asArray(child(group, 'include'))) add(type, included, `group ${name}`)
    }
  }
  for (const [family, label] of Object.entries({ ...FAMILY_LABELS, bridge: 'bridge' })) {
    for (const [chain, rulesets] of childEntries(at('firewall'), family)) {
      for (const [key, ruleset] of childEntries({ rulesets }, 'rulesets')) {
        const name = rulesetName(chain, key)
        addRules(ruleset, family === 'ipv6' ? 'ipv6' : 'ipv4', (number) => `${label} rule ${number} of ${name}`)
      }
    }
  }
  for (const kind of ['source', 'destination']) {
    addRules(at('nat', kind), 'ipv4', (number) => `${kind} NAT rule ${number}`)
    addRules(at('nat66', kind), 'ipv6', (number) => `${kind} NAT66 rule ${number}`)
  }
  for (const [name, route] of childEntries(at('policy'), 'route')) {
    addRules(route, 'ipv4', (number) => `rule ${number} of policy route ${name}`)
  }
  for (const [name, route] of childEntries(at('policy'), 'route6')) {
    addRules(route, 'ipv6', (number) => `rule ${number} of policy route6 ${name}`)
  }
  addRules(at('load-balancing', 'wan'), 'ipv4', (number) => `WAN rule ${number}`)
  for (const family of ['ipv4', 'ipv6'] as const) {
    const ignored = at('system', 'conntrack', 'ignore', family)
    addRules(ignored, family, (number) => `${FAMILY_LABELS[family]} conntrack ignore rule ${number}`)
  }
  return uses
}

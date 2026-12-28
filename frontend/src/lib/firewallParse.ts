import {
  BASE_CHAINS,
  FIREWALL_FAMILIES,
  GROUP_MEMBER_LEAF,
  GROUP_TYPES,
  type BaseChain,
  type FirewallFamily,
  type FirewallGroup,
  type FirewallMatch,
  type FirewallRule,
  type FirewallRuleset,
  type FirewallZone,
  type GroupType,
  type RulesetNames,
} from './firewallTypes'
import { isRecord, asString, asArray, child, entriesOf, hasOtherKeys, isFlagPresent } from './configTree'

// --- zones ---------------------------------------------------------------

const parseRulesetNames = (raw: unknown): RulesetNames => ({
  name: asString(child(raw, 'name')) ?? '',
  ipv6Name: asString(child(raw, 'ipv6-name')) ?? '',
})

export function parseZones(firewall: unknown): FirewallZone[] {
  return entriesOf(child(firewall, 'zone')).map(([name, raw]) => {
    const member = child(raw, 'member')
    const oldMemberPath = child(raw, 'interface') !== undefined
    return {
      name,
      description: asString(child(raw, 'description')) ?? '',
      localZone: isFlagPresent(raw, 'local-zone'),
      interfaces: asArray(oldMemberPath ? child(raw, 'interface') : child(member, 'interface')),
      oldMemberPath,
      vrfs: asArray(child(member, 'vrf')),
      defaultAction: asString(child(raw, 'default-action')) ?? '',
      defaultLog: isFlagPresent(raw, 'default-log'),
      defaultRulesets: parseRulesetNames(child(raw, 'default-firewall')),
      from: entriesOf(child(raw, 'from')).map(([zone, source]) => ({
        zone,
        ...parseRulesetNames(child(source, 'firewall')),
      })),
    }
  })
}

/** What is wrong with the name of a zone or a custom ruleset. */
export function firewallNameError(name: string): string | undefined {
  if (!/^[a-zA-Z0-9][\w\-.]*$/.test(name)) return 'Use only letters, digits, -, _ and ., starting with a letter or digit.'
}

export function zonePath(name: string, ...rest: string[]): string[] {
  return ['firewall', 'zone', name, ...rest]
}

// --- groups ----------------------------------------------------------------

export function parseGroups(firewall: unknown): FirewallGroup[] {
  return GROUP_TYPES.flatMap((type) =>
    entriesOf(child(child(firewall, 'group'), type)).map(([name, raw]) => ({
      type,
      name,
      description: asString(child(raw, 'description')) ?? '',
      members: asArray(child(raw, GROUP_MEMBER_LEAF[type])),
      includes: asArray(child(raw, 'include')),
    })),
  )
}

/** The groups that rules fill. They have no members in the configuration. */
export function dynamicGroupNames(firewall: unknown): string[] {
  return entriesOf(child(child(firewall, 'group'), 'dynamic-group')).flatMap(([, groups]) =>
    entriesOf(groups).map(([name]) => name),
  )
}

export function groupPath(type: GroupType, name: string, ...rest: string[]): string[] {
  return ['firewall', 'group', type, name, ...rest]
}

// --- rulesets / rules ------------------------------------------------------

export interface RulesetRef {
  id: string
  kind: 'base' | 'custom'
  family: FirewallFamily
}

/** Builds the VyOS path prefix for a ruleset (everything up to, but
 * not including, its own fields like default-action or rule/<N>). */
export function rulesetPath(ref: RulesetRef, ...rest: string[]): string[] {
  if (ref.kind === 'base') {
    return ['firewall', ref.family, ref.id, 'filter', ...rest]
  }
  return ['firewall', ref.family, 'name', ref.id, ...rest]
}

export function rulePath(ref: RulesetRef, ruleNumber: string, ...rest: string[]): string[] {
  return rulesetPath(ref, 'rule', ruleNumber, ...rest)
}

/** The actions the rule form offers. A rule can have others. */
export const RULE_ACTIONS = [
  'accept',
  'drop',
  'reject',
  'continue',
  'jump',
  'queue',
  'return',
  'synproxy',
]

const MATCH_GROUPS = ['address-group', 'network-group', 'port-group', 'mac-group', 'domain-group']

function parseMatch(raw: unknown): FirewallMatch {
  const groupRoot = child(raw, 'group')
  return {
    address: asString(child(raw, 'address')),
    port: asString(child(raw, 'port')),
    macAddress: asString(child(raw, 'mac-address')),
    addressGroup: asString(child(groupRoot, 'address-group')),
    networkGroup: asString(child(groupRoot, 'network-group')),
    portGroup: asString(child(groupRoot, 'port-group')),
    macGroup: asString(child(groupRoot, 'mac-group')),
    domainGroup: asString(child(groupRoot, 'domain-group')),
    other: hasOtherKeys(raw, ['address', 'port', 'mac-address', 'group']) || hasOtherKeys(groupRoot, MATCH_GROUPS),
  }
}

/** VyOS's ICMP-matching node is named differently depending on family
 * - `icmp` under `firewall ipv4 ...`, `icmpv6` under `firewall ipv6
 * ...` - confirmed against VyOS's own docs (see firewallTypes.ts's
 * FirewallFamily doc comment). The only family-specific difference at
 * the rule-match level; every other field (including group-reference
 * leaf names like `address-group`/`port-group`) is identical between
 * the two trees. */
export function icmpNodeName(family: FirewallFamily): string {
  return family === 'ipv6' ? 'icmpv6' : 'icmp'
}

function parseRule(family: FirewallFamily, number: string, raw: unknown): FirewallRule {
  return {
    number,
    action: asString(child(raw, 'action')),
    jumpTarget: asString(child(raw, 'jump-target')),
    protocol: asString(child(raw, 'protocol')),
    description: asString(child(raw, 'description')),
    disabled: isFlagPresent(raw, 'disable'),
    log: isFlagPresent(raw, 'log'),
    source: parseMatch(child(raw, 'source')),
    destination: parseMatch(child(raw, 'destination')),
    inboundInterface: asString(child(child(raw, 'inbound-interface'), 'name')),
    outboundInterface: asString(child(child(raw, 'outbound-interface'), 'name')),
    icmpTypeName: asString(child(child(raw, icmpNodeName(family)), 'type-name')),
    raw,
  }
}

function parseRules(family: FirewallFamily, raw: unknown): FirewallRule[] {
  const ruleRoot = child(raw, 'rule')
  if (!isRecord(ruleRoot)) return []
  return Object.entries(ruleRoot)
    .map(([number, r]) => parseRule(family, number, r))
    .sort((a, b) => Number(a.number) - Number(b.number))
}

/** Parses the three base chains (forward/input/output filter) plus
 * every custom chain under `firewall <family> name <...>`, for both
 * ipv4 and ipv6 - genuinely separate rulesets in VyOS's config tree
 * that just happen to mirror each other's shape almost exactly (see
 * FirewallFamily's doc comment for the one exception). The raw
 * prerouting/output-raw chains aren't modeled - see the module doc
 * comment in firewallTypes.ts. `allBaseChains` includes those without any
 * configuration. */
export function parseRulesets(firewall: unknown, allBaseChains = false): FirewallRuleset[] {
  const rulesets: FirewallRuleset[] = []

  for (const family of FIREWALL_FAMILIES) {
    const familyRoot = child(firewall, family)

    for (const chain of BASE_CHAINS as readonly BaseChain[]) {
      const filterRoot = child(child(familyRoot, chain), 'filter')
      if (!isRecord(filterRoot) && !allBaseChains) continue
      rulesets.push({
        id: chain,
        kind: 'base',
        family,
        defaultAction: asString(child(filterRoot, 'default-action')),
        description: asString(child(filterRoot, 'description')),
        rules: parseRules(family, filterRoot),
      })
    }

    const nameRoot = child(familyRoot, 'name')
    if (isRecord(nameRoot)) {
      for (const [name, raw] of Object.entries(nameRoot)) {
        rulesets.push({
          id: name,
          kind: 'custom',
          family,
          defaultAction: asString(child(raw, 'default-action')),
          defaultJumpTarget: asString(child(raw, 'default-jump-target')),
          description: asString(child(raw, 'description')),
          rules: parseRules(family, raw),
        })
      }
    }
  }

  return rulesets
}

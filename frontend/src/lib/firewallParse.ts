import {
  BASE_CHAINS,
  BRIDGE_CHAINS,
  FAMILY_LABELS,
  FIREWALL_FAMILIES,
  GROUP_MEMBER_LEAF,
  GROUP_TYPES,
  isDynamicType,
  RAW_CHAINS,
  type FirewallGroup,
  type FirewallMatch,
  type FirewallRule,
  type FirewallRuleset,
  type FirewallZone,
  type ZoneWithin,
  type GroupType,
  type MatchFormValues,
  type RuleFamily,
  type RulesetNames,
} from './firewallTypes'
import { readFields, type FieldPaths } from './configOps'
import { isRecord, asString, asArray, child, entriesOf, isFlagPresent } from './configTree'

// --- zones ---------------------------------------------------------------

const parseRulesetNames = (raw: unknown): RulesetNames => ({
  name: asString(child(raw, 'name')) ?? '',
  ipv6Name: asString(child(raw, 'ipv6-name')) ?? '',
})

function parseWithin(raw: unknown): ZoneWithin {
  const rulesets = child(raw, 'firewall')
  const action = child(raw, 'action')
  return {
    filter: action === 'accept' || action === 'drop' ? action : rulesets ? 'ruleset' : '',
    ...parseRulesetNames(rulesets),
  }
}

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
      within: parseWithin(child(raw, 'intra-zone-filtering')),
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
    entriesOf(groupNodes(type).reduce(child, child(firewall, 'group'))).map(([name, raw]) => ({
      type,
      name,
      description: asString(child(raw, 'description')) ?? '',
      members: asArray(child(raw, GROUP_MEMBER_LEAF[type] ?? '')),
      includes: asArray(child(raw, 'include')),
      url: asString(child(raw, 'url')) ?? '',
      interval: asString(child(raw, 'interval')) ?? '',
    })),
  )
}

const groupNodes = (type: GroupType) =>
  isDynamicType(type) ? ['dynamic-group', type.replace('dynamic-', '')] : [type]

export function groupPath(type: GroupType, name: string, ...rest: string[]): string[] {
  return ['firewall', 'group', ...groupNodes(type), name, ...rest]
}

// --- rulesets / rules ------------------------------------------------------

/** Where rules are: in a ruleset of the firewall, or in a policy route. */
export interface RulesetRef {
  id: string
  kind: FirewallRuleset['kind'] | 'policy'
  family: RuleFamily
}

/** What to call it, such as "IPv4 ruleset input". */
export const rulesetTitle = ({ id, kind, family }: RulesetRef) =>
  `${FAMILY_LABELS[family]} ${RULESET_KINDS[kind]} ${id}`

export const RULESET_KINDS: Record<RulesetRef['kind'], string> = {
  base: 'ruleset',
  raw: 'raw ruleset',
  custom: 'ruleset',
  policy: 'policy route',
}

/** Builds the VyOS path prefix for a ruleset (everything up to, but
 * not including, its own fields like default-action or rule/<N>). */
export function rulesetPath(ref: RulesetRef, ...rest: string[]): string[] {
  if (ref.kind === 'policy') {
    return ['policy', ref.family === 'ipv6' ? 'route6' : 'route', ref.id, ...rest]
  }
  if (ref.kind === 'base') {
    return ['firewall', ref.family, ref.id, 'filter', ...rest]
  }
  if (ref.kind === 'raw') {
    return ['firewall', ref.family, ref.id, 'raw', ...rest]
  }
  return ['firewall', ref.family, 'name', ref.id, ...rest]
}

export function rulePath(ref: RulesetRef, ruleNumber: string, ...rest: string[]): string[] {
  return rulesetPath(ref, 'rule', ruleNumber, ...rest)
}

export const BLANK_MATCH: MatchFormValues = {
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
  domainGroup: '',
  portGroup: '',
  macGroup: '',
  remoteGroup: '',
  dynamicGroup: '',
  countries: [],
  asNumbers: [],
  geoipInverse: false,
}

const MATCH_PATHS: FieldPaths<MatchFormValues> = {
  address: ['address'],
  addressMask: ['address-mask'],
  fqdn: ['fqdn'],
  port: ['port'],
  macAddress: ['mac-address'],
  macAddressMask: ['mac-address-mask'],
  addressGroup: ['group', 'address-group'],
  networkGroup: ['group', 'network-group'],
  ipv6AddressGroup: ['group', 'ipv6-address-group'],
  ipv6NetworkGroup: ['group', 'ipv6-network-group'],
  domainGroup: ['group', 'domain-group'],
  portGroup: ['group', 'port-group'],
  macGroup: ['group', 'mac-group'],
  remoteGroup: ['group', 'remote-group'],
  dynamicGroup: ['group', 'dynamic-address-group'],
  countries: ['geoip', 'country-code'],
  asNumbers: ['geoip', 'asn'],
  geoipInverse: ['geoip', 'inverse-match'],
}
const BRIDGE_MATCH_PATHS: FieldPaths<MatchFormValues> = {
  ...MATCH_PATHS,
  addressGroup: ['group', 'ipv4-address-group'],
  networkGroup: ['group', 'ipv4-network-group'],
}
export const matchPaths = (family: RuleFamily) => (family === 'bridge' ? BRIDGE_MATCH_PATHS : MATCH_PATHS)

/** Whether `node` has options besides those at `paths`. */
export function hasOtherOptions(node: unknown, paths: string[][]): boolean {
  if (!isRecord(node)) return false
  return Object.entries(node).some(([key, value]) => {
    const known = paths.filter(([first]) => first === key)
    const below = known.filter((path) => path.length > 1).map((path) => path.slice(1))
    return known.length === 0 || (below.length > 0 && hasOtherOptions(value, below))
  })
}

/** The source or destination of a rule. */
export const parseMatch = (family: RuleFamily, raw: unknown): FirewallMatch => ({
  ...readFields(raw, BLANK_MATCH, matchPaths(family)),
  other: hasOtherOptions(raw, Object.values(matchPaths(family))),
})

function parseRule(family: RuleFamily, number: string, raw: unknown): FirewallRule {
  return {
    family,
    number,
    action: asString(child(raw, 'action')),
    jumpTarget: asString(child(raw, 'jump-target')),
    protocol: asString(child(raw, 'protocol')),
    description: asString(child(raw, 'description')),
    disabled: isFlagPresent(raw, 'disable'),
    raw,
  }
}

export function parseRules(family: RuleFamily, raw: unknown): FirewallRule[] {
  const ruleRoot = child(raw, 'rule')
  if (!isRecord(ruleRoot)) return []
  return Object.entries(ruleRoot)
    .map(([number, r]) => parseRule(family, number, r))
    .sort((a, b) => Number(a.number) - Number(b.number))
}

type Chains = [family: RuleFamily, kind: FirewallRuleset['kind'], ids: readonly string[]]
const CHAINS: Chains[] = [
  ...FIREWALL_FAMILIES.flatMap((family): Chains[] => [
    [family, 'base', BASE_CHAINS],
    [family, 'raw', RAW_CHAINS],
  ]),
  ['bridge', 'base', BRIDGE_CHAINS],
]

function parseRuleset(ref: Omit<RulesetRef, 'kind'> & Pick<FirewallRuleset, 'kind'>, raw: unknown): FirewallRuleset {
  return {
    ...ref,
    defaultAction: asString(child(raw, 'default-action')),
    defaultJumpTarget: asString(child(raw, 'default-jump-target')),
    defaultLog: isFlagPresent(raw, 'default-log'),
    disableConntrack: isFlagPresent(raw, 'disable-conntrack'),
    description: asString(child(raw, 'description')),
    rules: parseRules(ref.family, raw),
  }
}

/** Parses the rulesets of IPv4, IPv6 and bridges, which are separate even if
 * they have the same name: the chains for all traffic, those before
 * connections are tracked ("raw"), and the custom ones. `allChains` includes
 * chains without any configuration. */
export function parseRulesets(firewall: unknown, allChains = false): FirewallRuleset[] {
  const chains = CHAINS.flatMap(([family, kind, ids]) =>
    ids.flatMap((id) => {
      const ref = { id, kind, family }
      const raw = rulesetPath(ref).slice(1).reduce(child, firewall)
      return isRecord(raw) || allChains ? parseRuleset(ref, raw) : []
    }),
  )
  const custom = [...FIREWALL_FAMILIES, 'bridge' as const].flatMap((family) => {
    const names = child(child(firewall, family), 'name')
    return Object.entries(isRecord(names) ? names : {}).map(([id, raw]) =>
      parseRuleset({ id, kind: 'custom', family }, raw),
    )
  })
  return [...chains, ...custom]
}

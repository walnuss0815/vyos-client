/**
 * Typed, UI-friendly shapes for the subset of VyOS's `firewall` config
 * tree this app has dedicated forms for. See firewallParse.ts for the
 * (pure, unit-tested) functions that convert the raw VyOS JSON tree
 * (as returned by GET /api/config/tree?path=firewall) into these
 * shapes, and back into ConfigOp path arrays for the pending-changes
 * cart.
 */

/** Confirmed against VyOS's own docs (docs.vyos.io/.../firewall/ipv6.html):
 * `firewall ipv6 ...` mirrors `firewall ipv4 ...` almost exactly (base
 * chains, custom `name <name>` chains, every match/action field this
 * app models) with exactly one structural difference at the rule
 * level: ipv6 rules have `icmpv6` and `hop-limit` nodes instead of
 * `icmp` and `ttl`, see firewallRuleForm.ts. */
export type FirewallFamily = 'ipv4' | 'ipv6'
export const FIREWALL_FAMILIES: readonly FirewallFamily[] = ['ipv4', 'ipv6']

/** Rules for bridged traffic match IPv4, IPv6 and other packets at once. */
export type RuleFamily = FirewallFamily | 'bridge'

export const BASE_CHAINS = ['forward', 'input', 'output'] as const
/** Those that see the traffic before connections are tracked. */
export const RAW_CHAINS = ['prerouting', 'output'] as const
export const BRIDGE_CHAINS = ['forward', 'input', 'output', 'prerouting'] as const

export const FAMILY_LABELS: Record<RuleFamily, string> = { ipv4: 'IPv4', ipv6: 'IPv6', bridge: 'Bridge' }

export const GROUP_TYPES = [
  'address-group',
  'ipv6-address-group',
  'network-group',
  'ipv6-network-group',
  'port-group',
  'interface-group',
  'mac-group',
  'domain-group',
  'remote-group',
  // Not the names of VyOS, see groupPath.
  'dynamic-address-group',
  'dynamic-ipv6-address-group',
] as const
export type GroupType = (typeof GROUP_TYPES)[number]

/** Groups that rules fill while the router runs. */
export const isDynamicType = (type: GroupType) => type.startsWith('dynamic-')

/** The VyOS leaf name each group type stores its members under. Remote and
 * dynamic groups have none in the configuration. */
export const GROUP_MEMBER_LEAF: Partial<Record<GroupType, string>> = {
  'address-group': 'address',
  'ipv6-address-group': 'address',
  'network-group': 'network',
  'ipv6-network-group': 'network',
  'port-group': 'port',
  'interface-group': 'interface',
  'mac-group': 'mac-address',
  'domain-group': 'address',
}

export const GROUP_TYPE_LABELS: Record<GroupType, string> = {
  'address-group': 'address group',
  'ipv6-address-group': 'IPv6 address group',
  'network-group': 'network group',
  'ipv6-network-group': 'IPv6 network group',
  'port-group': 'port group',
  'interface-group': 'interface group',
  'mac-group': 'MAC group',
  'domain-group': 'domain group',
  'remote-group': 'remote group',
  'dynamic-address-group': 'dynamic group',
  'dynamic-ipv6-address-group': 'dynamic IPv6 group',
}

/** The label at the start of a title. */
export const groupTypeTitle = (type: GroupType) => GROUP_TYPE_LABELS[type].replace(/^./, (c) => c.toUpperCase())

export interface FirewallGroup {
  type: GroupType
  name: string
  description: string
  members: string[]
  /** Other groups of the same type whose members count too. */
  includes: string[]
  /** Where the members of a remote group come from. A login in it is masked. */
  url: string
  /** How often they are loaded, '' for the default. */
  interval: string
}

/** The custom rulesets for each family, or '' for none. */
export interface RulesetNames {
  name: string
  ipv6Name: string
}

/** The rulesets for traffic that enters a zone from `zone`. */
interface ZoneSource extends RulesetNames {
  zone: string
}

/** The settings of a zone that its form has. */
export interface ZoneSettings {
  description: string
  localZone: boolean
  interfaces: string[]
  vrfs: string[]
  /** What applies to sources without an entry in `from`, before the default
   * action. */
  defaultRulesets: RulesetNames
  /** '' = not set: VyOS drops then. */
  defaultAction: string
  defaultLog: boolean
  within: ZoneWithin
  from: ZoneSource[]
}

/** What happens to traffic between the members of a zone. */
export interface ZoneWithin extends RulesetNames {
  /** '' = not set: VyOS accepts it then. */
  filter: '' | 'accept' | 'drop' | 'ruleset'
}

export interface FirewallZone extends ZoneSettings {
  name: string
  /** Whether the interfaces are at `interface`, as in older VyOS versions,
   * instead of `member interface`. */
  oldMemberPath: boolean
}

/** The source or destination of a rule, '' for what is not set. */
export interface MatchFormValues {
  address: string
  addressMask: string
  fqdn: string
  port: string
  macAddress: string
  macAddressMask: string
  /** In a bridge rule, the groups for IPv4. */
  addressGroup: string
  networkGroup: string
  /** Only in a bridge rule. */
  ipv6AddressGroup: string
  ipv6NetworkGroup: string
  domainGroup: string
  portGroup: string
  macGroup: string
  remoteGroup: string
  dynamicGroup: string
  /** In lower case, such as "de". */
  countries: string[]
  asNumbers: string[]
  /** Whether it matches all but these countries or AS numbers. */
  geoipInverse: boolean
}

export interface FirewallMatch extends MatchFormValues {
  /** Whether it has conditions besides these. */
  other: boolean
}

/** The form and the summaries of the list read everything else from `raw`,
 * only when they need it: there can be thousands of rules. */
export interface FirewallRule {
  family: RuleFamily
  number: string
  action?: string
  jumpTarget?: string
  protocol?: string
  description?: string
  disabled: boolean
  /** The rule's full config subtree as VyOS returned it, so settings
   * the form doesn't model survive a reorder. */
  raw: unknown
}

export interface FirewallRuleset {
  /** The chain, such as "forward", or the custom chain's own name (from
   * `firewall <family> name <name>`). */
  id: string
  kind: 'base' | 'raw' | 'custom'
  /** ipv4/ipv6 are genuinely separate rulesets in VyOS's config tree
   * (`firewall ipv4 forward filter` vs `firewall ipv6 forward
   * filter`, and likewise for custom `name <name>` chains) - a base
   * chain or custom name can exist under one family, the other, or
   * both simultaneously as unrelated rulesets that just happen to
   * share an id. */
  family: RuleFamily
  /** undefined = not set: VyOS drops then in a custom chain, and accepts in
   * the others. */
  defaultAction?: string
  /** Where the default action `jump` leads to. */
  defaultJumpTarget?: string
  /** Whether traffic that no rule matches is logged. */
  defaultLog: boolean
  /** Whether connections aren't tracked. Only IPv4 and IPv6 base
   * chains have this. */
  disableConntrack: boolean
  description?: string
  rules: FirewallRule[]
}

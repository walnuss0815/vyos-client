/**
 * Typed, UI-friendly shapes for the subset of VyOS's `firewall` config
 * tree this app has dedicated forms for. See firewallParse.ts for the
 * (pure, unit-tested) functions that convert the raw VyOS JSON tree
 * (as returned by GET /api/config/tree?path=firewall) into these
 * shapes, and back into ConfigOp path arrays for the pending-changes
 * cart.
 *
 * Anything not modeled here (geoip matching, dynamic groups, remote
 * groups, per-rule log-options, output/prerouting raw chains, granular
 * connection timeouts, ...) is still fully editable via the Config Tree
 * page - these types intentionally cover the common case, not every
 * field VyOS's firewall supports.
 */

/** Confirmed against VyOS's own docs (docs.vyos.io/.../firewall/ipv6.html):
 * `firewall ipv6 ...` mirrors `firewall ipv4 ...` almost exactly (base
 * chains, custom `name <name>` chains, every match/action field this
 * app models) with exactly one structural difference at the rule
 * level - ICMP matching is a `icmpv6` node under ipv6 rules, not
 * `icmp` - handled in firewallParse.ts/firewallRuleForm.ts, not part
 * of this type (FirewallRule.icmpTypeName is deliberately
 * family-agnostic at the UI-type level). */
export type FirewallFamily = 'ipv4' | 'ipv6'
export const FIREWALL_FAMILIES: readonly FirewallFamily[] = ['ipv4', 'ipv6']

export const BASE_CHAINS = ['forward', 'input', 'output'] as const
export type BaseChain = (typeof BASE_CHAINS)[number]

export const FAMILY_LABELS: Record<FirewallFamily, string> = { ipv4: 'IPv4', ipv6: 'IPv6' }

export const GROUP_TYPES = [
  'address-group',
  'ipv6-address-group',
  'network-group',
  'ipv6-network-group',
  'port-group',
  'interface-group',
  'mac-group',
  'domain-group',
] as const
export type GroupType = (typeof GROUP_TYPES)[number]

/** The VyOS leaf name each group type stores its members under. */
export const GROUP_MEMBER_LEAF: Record<GroupType, string> = {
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
  /** '' = not set: VyOS drops then. */
  defaultAction: string
  defaultLog: boolean
  from: ZoneSource[]
}

export interface FirewallZone extends ZoneSettings {
  name: string
  vrfs: string[]
  /** What applies to sources without an entry in `from`, before the default
   * action. */
  defaultRulesets: RulesetNames
  /** Whether the interfaces are at `interface`, as in older VyOS versions,
   * instead of `member interface`. */
  oldMemberPath: boolean
}

export interface FirewallMatch {
  address?: string
  port?: string
  addressGroup?: string
  networkGroup?: string
  portGroup?: string
  macGroup?: string
  domainGroup?: string
  macAddress?: string
  /** Whether it has conditions besides these. */
  other: boolean
}

export interface FirewallRule {
  number: string
  action?: string
  jumpTarget?: string
  protocol?: string
  description?: string
  disabled: boolean
  log: boolean
  source: FirewallMatch
  destination: FirewallMatch
  inboundInterface?: string
  outboundInterface?: string
  icmpTypeName?: string
  /** The rule's full config subtree as VyOS returned it, so settings
   * the form doesn't model (state, limit, tcp flags, ...) survive a
   * reorder. */
  raw?: unknown
}

export interface FirewallRuleset {
  /** "forward" | "input" | "output" for a base chain, or the custom
   * chain's own name (from `firewall <family> name <name>`). */
  id: string
  kind: 'base' | 'custom'
  /** ipv4/ipv6 are genuinely separate rulesets in VyOS's config tree
   * (`firewall ipv4 forward filter` vs `firewall ipv6 forward
   * filter`, and likewise for custom `name <name>` chains) - a base
   * chain or custom name can exist under one family, the other, or
   * both simultaneously as unrelated rulesets that just happen to
   * share an id. */
  family: FirewallFamily
  /** undefined = not set: VyOS accepts then in a base chain, and drops in
   * a custom one. */
  defaultAction?: string
  /** Where the default action `jump` leads to. */
  defaultJumpTarget?: string
  description?: string
  rules: FirewallRule[]
}

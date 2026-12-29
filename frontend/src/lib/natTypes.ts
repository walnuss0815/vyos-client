/**
 * Typed, UI-friendly shapes for `nat` and `nat66` - see natParse.ts
 * for the (pure, unit-tested) functions that convert the raw VyOS
 * JSON tree (as returned by GET /api/config/tree?path=nat) into these
 * shapes, and back into ConfigOp path arrays for the pending-changes
 * cart.
 *
 * Confirmed against docs.vyos.io and vyos-1x's own interface-
 * definition XML source (`interface-definitions/nat.xml.in` and its
 * `include/nat-*.xml.i`/`include/firewall/*.xml.i` includes). NAT44
 * rule matching turned out to reuse the *exact* same source/
 * destination address+port+group shape as Firewall rules
 * (firewallTypes.ts's FirewallMatch) - VyOS's nftables-based NAT and
 * Firewall implementations share this matching vocabulary - so
 * NATMatch deliberately mirrors it (address, port, addressGroup,
 * networkGroup, portGroup, ...), including reusing the *same* underlying
 * `firewall group` entries this app's Firewall UI already manages.
 *
 * `nat source`/`nat destination` rules share one type (NATRule,
 * tagged by `kind`) since - other than interface direction and a
 * couple of kind-specific translation details (masquerade only makes
 * sense for source; redirect-to-localhost only for destination) -
 * their schemas are otherwise identical. `nat static` (1-to-1 NAT) is
 * a materially simpler, separate feature (a single destination
 * address maps to a single translation address, no port/protocol/
 * group matching at all) and gets its own type, NATStaticRule.
 *
 * CGNAT is in natCgnatForm.ts. The load balancing here is one of nftables, and
 * unrelated to HAProxy, see loadBalancingHaproxyForm.ts.
 *
 * NAT66 rules are the same again, for IPv6 and below `nat66`, but have no
 * domain names, interface groups, packet types, load balancing, mapping options
 * and redirect. NAT64 is something else, see nat64Form.ts.
 */

export type NATRuleKind = 'source' | 'destination' | 'source66' | 'destination66'

export interface NATMatch {
  address?: string
  port?: string
  addressGroup?: string
  networkGroup?: string
  portGroup?: string
  macGroup?: string
  domainGroup?: string
  /** Only for IPv4. */
  fqdn?: string
  /** Whether it has conditions besides these. */
  other: boolean
}

/** One of the addresses that a rule spreads connections over. */
export interface NATBackend {
  address: string
  weight: string
}

export interface NATRule {
  kind: NATRuleKind
  /** The tag-node identifier - VyOS's own rule number. */
  number: string
  description?: string
  /** `outbound-interface name` for source rules, `inbound-interface
   * name` for destination rules. */
  interfaceName?: string
  /** A group of interfaces instead of a single one. */
  interfaceGroup?: string
  packetType?: string
  /** Whether it has conditions that this type doesn't cover. */
  otherConditions: boolean
  protocol?: string
  source: NATMatch
  destination: NATMatch
  /** Source rules only: an address/prefix/range, or the literal
   * string 'masquerade' (use the outbound interface's own address). */
  translationAddress?: string
  translationPort?: string
  /** Destination rules only - `translation redirect port <n>`,
   * VyOS's shorthand for "always redirect to the router itself". */
  redirectPort?: string
  /** A translation that the form doesn't cover: `translation redirect`
   * without a port. */
  otherTranslation?: 'redirect'
  addressMapping?: string
  portMapping?: string
  backends: NATBackend[]
  /** What decides about the backend, nothing for a random one. */
  hash: string[]
  disabled: boolean
  exclude: boolean
  log: boolean
}

export interface NATStaticRule {
  number: string
  description?: string
  destinationAddress?: string
  /** `inbound-interface` - a plain leaf for static rules (unlike
   * source/destination rules' interface *node* with its own
   * name/group children), so this is the whole value, not just a
   * name sub-field. */
  interfaceName?: string
  translationAddress?: string
  log: boolean
}

export interface NATConfig {
  sourceRules: NATRule[]
  destinationRules: NATRule[]
  staticRules: NATStaticRule[]
}

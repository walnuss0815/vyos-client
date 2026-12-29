import { entryOps, fieldOps } from './configOps'
import { zonePath } from './firewallParse'
import type { FirewallFamily, FirewallZone, RulesetNames, ZoneSettings, ZoneWithin } from './firewallTypes'
import type { ConfigOp } from './vyosApi'

const NO_RULESETS: RulesetNames = { name: '', ipv6Name: '' }

/** The settings of a new zone. */
export const blankZone: ZoneSettings = {
  description: '',
  localZone: false,
  interfaces: [],
  vrfs: [],
  defaultRulesets: NO_RULESETS,
  defaultAction: 'drop',
  defaultLog: false,
  within: { filter: '', ...NO_RULESETS },
  from: [],
}

/** What to queue to turn the settings `before` of a zone into `after`;
 * `before` is undefined for a new one. */
export function zoneToOps(
  name: string,
  before: ZoneSettings | undefined,
  after: ZoneSettings,
  oldMemberPath: boolean,
): ConfigOp[] {
  const old = before ?? { ...blankZone, defaultAction: '' }
  return [
    ...fieldOps<ZoneSettings>(zonePath(name), old, after, {
      description: ['description'],
      localZone: ['local-zone'],
      interfaces: oldMemberPath ? ['interface'] : ['member', 'interface'],
      vrfs: ['member', 'vrf'],
      defaultAction: ['default-action'],
      defaultLog: ['default-log'],
    }),
    // VyOS rejects both nodes when they are empty.
    ...fieldOps<RulesetNames>(
      zonePath(name, 'default-firewall'),
      old.defaultRulesets,
      after.defaultRulesets,
      { name: ['name'], ipv6Name: ['ipv6-name'] },
      [[]],
    ),
    ...withinOps(zonePath(name, 'intra-zone-filtering'), old.within, after.within),
    ...entryOps({
      path: zonePath(name, 'from'),
      id: 'zone',
      before: old.from,
      after: after.from,
      blank: { name: '', ipv6Name: '' },
      fields: { name: ['firewall', 'name'], ipv6Name: ['firewall', 'ipv6-name'] },
      nodes: [[]],
    }),
  ]
}

function withinOps(path: string[], before: ZoneWithin, after: ZoneWithin): ConfigOp[] {
  const fields = ({ filter, name, ipv6Name }: ZoneWithin) => ({
    action: filter === 'ruleset' ? '' : filter,
    ...(filter === 'ruleset' ? { name, ipv6Name } : NO_RULESETS),
  })
  return fieldOps(
    path,
    fields(before),
    fields(after),
    { action: ['action'], name: ['firewall', 'name'], ipv6Name: ['firewall', 'ipv6-name'] },
    [[], ['firewall']],
  )
}

/** What applies to traffic of one family from one zone to another: a ruleset,
 * or the default action without one. */
export function appliedBetween(
  from: string,
  to: FirewallZone,
  family: FirewallFamily,
  zones: FirewallZone[],
): { ruleset: string; isDefault: boolean; action: string } {
  const key = family === 'ipv6' ? 'ipv6Name' : 'name'
  const own = to.from.find((source) => source.zone === from)
  const local = zones.find((zone) => zone.localZone && zone.name === from)
  // What the router sends: VyOS then skips the defaults of the target zone if it
  // has any ruleset for the router, and ends with the action of the local zone.
  const fallback = local && own ? '' : to.defaultRulesets[key]
  return {
    ruleset: own?.[key] || fallback,
    isDefault: !own?.[key],
    action: (local ?? to).defaultAction || 'drop',
  }
}

/** What the commit or the router does if the zone is deleted, if it isn't
 * obvious. */
export function zoneDeleteWarning(zone: FirewallZone, others: FirewallZone[]): string | undefined {
  const users = others.filter((other) => other.name !== zone.name && other.from.some(({ zone: from }) => from === zone.name))
  const warnings = [
    users.length > 0 &&
      `The commit fails while these zones still have rulesets for traffic from ${zone.name}: ${users.map(({ name }) => name).join(', ')}.`,
    zone.localZone && 'Zones then no longer filter the traffic to and from the router itself.',
  ].filter(Boolean)
  return warnings.join(' ') || undefined
}

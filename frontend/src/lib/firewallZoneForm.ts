import { entryOps, fieldOps } from './configOps'
import { zonePath } from './firewallParse'
import type { FirewallZone, ZoneSettings } from './firewallTypes'
import type { ConfigOp } from './vyosApi'

/** The settings of a new zone. */
export const blankZone: ZoneSettings = {
  description: '',
  localZone: false,
  interfaces: [],
  defaultAction: 'drop',
  defaultLog: false,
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
      defaultAction: ['default-action'],
      defaultLog: ['default-log'],
    }),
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

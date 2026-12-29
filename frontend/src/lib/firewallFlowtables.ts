import { fieldOps, readFields } from './configOps'
import { child, childEntries, entriesOf } from './configTree'
import { rulesetName } from './firewallGroupUses'
import { FAMILY_LABELS, FIREWALL_FAMILIES } from './firewallTypes'
import { get } from './queuedRows'
import type { ConfigOp } from './vyosApi'

export interface Flowtable {
  name: string
  description: string
  interfaces: string[]
  /** '' = not set, which means software. */
  offload: string
}

export const blankFlowtable: Flowtable = { name: '', description: '', interfaces: [], offload: '' }

const PATHS = { description: ['description'], interfaces: ['interface'], offload: ['offload'] }

export const flowtablePath = (name: string) => ['firewall', 'flowtable', name]

export const parseFlowtables = (firewall: unknown): Flowtable[] =>
  childEntries(firewall, 'flowtable').map(([name, raw]) => ({
    ...readFields<Omit<Flowtable, 'name'>>(raw, blankFlowtable, PATHS),
    name,
  }))

/** `before` is undefined for a new one. */
export const flowtableToOps = (before: Flowtable | undefined, after: Flowtable): ConfigOp[] =>
  fieldOps<Omit<Flowtable, 'name'>>(flowtablePath(after.name.trim()), before ?? blankFlowtable, after, PATHS)

export interface FlowtableUse {
  flowtable: string
  /** Such as "IPv4 rule 10 of forward". */
  user: string
  /** Disabled rules do nothing, but VyOS needs their flowtable too. */
  disabled: boolean
}

/** What sends connections to flowtables. VyOS rejects the commit if one of
 * them is missing then. */
export function parseFlowtableUses(firewall: unknown): FlowtableUse[] {
  const rules = FIREWALL_FAMILIES.flatMap((family) =>
    entriesOf(child(firewall, family)).flatMap(([chain, rulesets]) =>
      entriesOf(rulesets).flatMap(([key, ruleset]) =>
        childEntries(ruleset, 'rule')
          .filter(([, rule]) => child(rule, 'action') === 'offload')
          .map(([number, rule]) => ({
            flowtable: String(child(rule, 'offload-target') ?? ''),
            user: `${FAMILY_LABELS[family]} rule ${number} of ${rulesetName(chain, key)}`,
            disabled: child(rule, 'disable') !== undefined,
          })),
      ),
    ),
  )
  const target = get(firewall, ['global-options', 'state-policy', 'offload', 'offload-target'])
  return target === undefined
    ? rules
    : [...rules, { flowtable: String(target), user: 'Global Options', disabled: false }]
}

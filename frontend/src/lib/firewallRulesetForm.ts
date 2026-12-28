import { asString, child, childEntries, entriesOf } from './configTree'
import { fieldOps } from './configOps'
import { rulesetName } from './firewallGroupUses'
import { rulesetPath, type RulesetRef } from './firewallParse'
import type { FirewallRuleset } from './firewallTypes'
import type { ConfigOp } from './vyosApi'

export interface RulesetSettings {
  description: string
  /** '' = not set. */
  defaultAction: string
  /** VyOS only accepts it with the default action `jump`. */
  defaultJumpTarget: string
  defaultLog: boolean
  /** Only base rulesets have it. */
  disableConntrack: boolean
}

export const rulesetSettings = (ruleset: FirewallRuleset | undefined): RulesetSettings => ({
  description: ruleset?.description ?? '',
  defaultAction: ruleset?.defaultAction ?? '',
  defaultJumpTarget: ruleset?.defaultJumpTarget ?? '',
  defaultLog: ruleset?.defaultLog ?? false,
  disableConntrack: ruleset?.disableConntrack ?? false,
})

/** `before` is undefined for a new ruleset. */
export function rulesetToOps(ref: RulesetRef, before: RulesetSettings | undefined, after: RulesetSettings): ConfigOp[] {
  return fieldOps<RulesetSettings>(
    rulesetPath(ref),
    before ?? rulesetSettings(undefined),
    after.defaultAction === 'jump' ? after : { ...after, defaultJumpTarget: '' },
    {
      description: ['description'],
      defaultAction: ['default-action'],
      defaultJumpTarget: ['default-jump-target'],
      defaultLog: ['default-log'],
      disableConntrack: ['disable-conntrack'],
    },
  )
}

/** What happens to packets that no rule matches. */
export const defaultActionOf = ({ kind, defaultAction }: Pick<FirewallRuleset, 'kind' | 'defaultAction'>) =>
  defaultAction ?? (kind === 'base' ? 'accept' : 'drop')

/** The same with what else happens then, such as "jump to X, logged". */
export function describeDefault(ruleset: FirewallRuleset): string {
  const target = ruleset.defaultJumpTarget ? ` to ${ruleset.defaultJumpTarget}` : ''
  return `${defaultActionOf(ruleset)}${target}${ruleset.defaultLog ? ', logged' : ''}`
}

/** Whether the ruleset can keep the user from reaching this app: it sees the
 * requests to the router or, like `output`, its replies. A custom ruleset does
 * if a zone or another ruleset sends them there. */
export function guardsRouter(firewall: unknown, { kind, id, family }: RulesetRef): boolean {
  if (kind === 'base') return id !== 'forward'
  const rulesets = child(firewall, family)
  const zones = childEntries(firewall, 'zone')
  const localZones = zones.filter(([, zone]) => child(zone, 'local-zone') !== undefined).map(([name]) => name)
  const zoneRulesets = zones.flatMap(([name, zone]) => [
    localZones.length > 0 && child(zone, 'default-firewall'),
    ...childEntries(zone, 'from')
      .filter(([source]) => localZones.includes(name) || localZones.includes(source))
      .map(([, source]) => child(source, 'firewall')),
  ])
  const jumpsFrom = (ruleset: unknown) => [
    child(ruleset, 'default-jump-target'),
    ...childEntries(ruleset, 'rule').map(([, rule]) => child(rule, 'jump-target')),
  ]

  const seen = new Set<string>()
  const next = [
    ...zoneRulesets.map((names) => child(names, family === 'ipv6' ? 'ipv6-name' : 'name')),
    ...['input', 'output'].flatMap((chain) => jumpsFrom(child(child(rulesets, chain), 'filter'))),
  ]
  while (next.length > 0) {
    const name = asString(next.pop())
    if (name === undefined || seen.has(name)) continue
    seen.add(name)
    next.push(...jumpsFrom(child(child(rulesets, 'name'), name)))
  }
  return seen.has(id)
}

/** Why VyOS would reject rules of a base ruleset that match the connection
 * state. `input` and `output` see the two directions of the same
 * connections, so they need tracking in both. */
export function conntrackProblems(firewall: unknown, { kind, id, family }: RulesetRef): string[] {
  if (kind !== 'base') return []
  const chains = id === 'forward' ? ['forward'] : ['input', 'output']
  const at = (chain: string) => child(child(child(firewall, family), chain), 'filter')
  const untracked = chains.filter((chain) => child(at(chain), 'disable-conntrack') !== undefined)
  if (untracked.length === 0) return []
  return chains.flatMap((chain) => {
    const rules = childEntries(at(chain), 'rule').filter(([, rule]) => child(rule, 'state') !== undefined)
    if (rules.length === 0) return []
    const numbers = rules.map(([number]) => number).join(', ')
    return `Rules of ${chain} match a connection state (${numbers}), but connections aren't tracked in ${untracked.join(' and ')}. Remove one of the two.`
  })
}

/** Everything that uses a custom ruleset. VyOS rejects the commit if the
 * ruleset is missing then. */
export function rulesetUsers(firewall: unknown, { id, family }: RulesetRef): string[] {
  const leaf = family === 'ipv6' ? 'ipv6-name' : 'name'
  const uses = (node: unknown) => child(node, leaf) === id

  const zones = entriesOf(child(firewall, 'zone')).flatMap(([zone, raw]) => [
    ...entriesOf(child(raw, 'from'))
      .filter(([, source]) => uses(child(source, 'firewall')))
      .map(([source]) => `zone ${zone} for traffic from ${source}`),
    uses(child(raw, 'default-firewall')) && `zone ${zone} by default`,
    uses(child(child(raw, 'intra-zone-filtering'), 'firewall')) && `zone ${zone} for traffic within it`,
  ])

  const rulesets = entriesOf(child(firewall, family)).flatMap(([chain, node]) =>
    entriesOf(node)
      .filter(([key]) => chain !== 'name' || key !== id)
      .flatMap(([key, ruleset]) => {
        const name = rulesetName(chain, key)
        return [
          child(ruleset, 'default-jump-target') === id && `the default action of ${name}`,
          ...entriesOf(child(ruleset, 'rule'))
            .filter(([, rule]) => child(rule, 'jump-target') === id)
            .map(([number]) => `rule ${number} of ${name}`),
        ]
      }),
  )

  return [...zones, ...rulesets].filter((user) => user !== false)
}

export function rulesetDeleteWarning(ruleset: FirewallRuleset, users: string[]): string {
  const rules = ruleset.rules.length
  return users.length > 0
    ? `The commit fails while these still use the ruleset: ${users.join(', ')}.`
    : `Nothing uses this ruleset. ${rules > 0 ? `Its rules (${rules}) are deleted too.` : 'It has no rules.'}`
}

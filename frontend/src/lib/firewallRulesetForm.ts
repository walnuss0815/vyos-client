import { child, entriesOf } from './configTree'
import { fieldOps } from './configOps'
import { rulesetPath, type RulesetRef } from './firewallParse'
import type { FirewallRuleset } from './firewallTypes'
import type { ConfigOp } from './vyosApi'

export interface RulesetSettings {
  description: string
  /** '' = not set. */
  defaultAction: string
  /** Has no field, but VyOS only accepts it with the default action `jump`. */
  defaultJumpTarget: string
}

export const rulesetSettings = (ruleset: FirewallRuleset | undefined): RulesetSettings => ({
  description: ruleset?.description ?? '',
  defaultAction: ruleset?.defaultAction ?? '',
  defaultJumpTarget: ruleset?.defaultJumpTarget ?? '',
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
    },
  )
}

/** What happens to packets that no rule matches. */
export const defaultActionOf = ({ kind, defaultAction }: Pick<FirewallRuleset, 'kind' | 'defaultAction'>) =>
  defaultAction ?? (kind === 'base' ? 'accept' : 'drop')

/** Whether the ruleset can keep the user from reaching this app: `output`
 * drops the replies. */
export const guardsRouter = ({ kind, id }: RulesetRef) => kind === 'base' && id !== 'forward'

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
        const name = chain === 'name' ? key : [chain, key].filter((part) => part !== 'filter').join(' ')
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

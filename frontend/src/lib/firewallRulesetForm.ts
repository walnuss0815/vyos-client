import { asString, child, childEntries, entriesOf } from './configTree'
import { fieldOps } from './configOps'
import { rulesetName } from './firewallGroupUses'
import { rulesetPath, type RulesetRef } from './firewallParse'
import type { FirewallRuleset } from './firewallTypes'
import { get } from './queuedRows'
import type { ConfigOp } from './vyosApi'

export interface RulesetSettings {
  description: string
  /** '' = not set. */
  defaultAction: string
  /** VyOS only accepts it with the default action `jump`. */
  defaultJumpTarget: string
  defaultLog: boolean
  /** See hasDisableConntrack. */
  disableConntrack: boolean
}

export const rulesetSettings = (ruleset: FirewallRuleset | undefined): RulesetSettings => ({
  description: ruleset?.description ?? '',
  defaultAction: ruleset?.defaultAction ?? '',
  defaultJumpTarget: ruleset?.defaultJumpTarget ?? '',
  defaultLog: ruleset?.defaultLog ?? false,
  disableConntrack: ruleset?.disableConntrack ?? false,
})

export const hasDisableConntrack = ({ kind, family }: RulesetRef) => kind === 'base' && family !== 'bridge'
export const hasDefaultLog = ({ kind, id }: RulesetRef) => kind !== 'raw' || id !== 'prerouting'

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
  defaultAction ?? (kind === 'custom' ? 'drop' : 'accept')

/** The same with what else happens then, such as "jump to X, logged". */
export function describeDefault(ruleset: FirewallRuleset): string {
  const target = ruleset.defaultJumpTarget ? ` to ${ruleset.defaultJumpTarget}` : ''
  return `${defaultActionOf(ruleset)}${target}${ruleset.defaultLog ? ', logged' : ''}`
}

interface ReachableOptions {
  /** Leaves out disabled rules, which VyOS doesn't load. */
  active?: boolean
}

/** All custom rulesets that these rulesets jump to, also from one to the next. */
function reachable(rulesets: unknown, from: unknown[], { active }: ReachableOptions = {}): Set<string> {
  const jumpsFrom = (ruleset: unknown) => [
    child(ruleset, 'default-jump-target'),
    ...childEntries(ruleset, 'rule')
      .filter(([, rule]) => !active || child(rule, 'disable') === undefined)
      .map(([, rule]) => child(rule, 'jump-target')),
  ]
  const seen = new Set<string>()
  const next = from.flatMap(jumpsFrom)
  while (next.length > 0) {
    const name = asString(next.pop())
    if (name === undefined || seen.has(name)) continue
    seen.add(name)
    next.push(...jumpsFrom(child(child(rulesets, 'name'), name)))
  }
  return seen
}

/** The rulesets of a chain: `filter` and `raw`. */
const chainRulesets = (rulesets: unknown, chain: string) => childEntries(rulesets, chain).map(([, ruleset]) => ruleset)

/** Whether the ruleset can keep the user from reaching this app: it sees the
 * requests to the router or, like `output`, its replies. A custom ruleset does
 * if a zone or another ruleset sends them there. For a bridge, that is only so
 * if the user comes through one. */
export function guardsRouter(firewall: unknown, ref: RulesetRef): boolean {
  if (ref.kind !== 'custom') return ref.id !== 'forward'
  const rulesets = child(firewall, ref.family)
  const chains = ['input', 'output', 'prerouting'].flatMap((chain) => chainRulesets(rulesets, chain))
  const zones = ref.family === 'bridge' ? [] : [{ rule: localZoneJumps(firewall, ref.family) }]
  return reachable(rulesets, [...chains, ...zones]).has(ref.id)
}

/** The rulesets between the router itself and the zones, as rules that jump
 * to them. */
function localZoneJumps(firewall: unknown, family: string) {
  const zones = childEntries(firewall, 'zone')
  const localZones = zones.filter(([, zone]) => child(zone, 'local-zone') !== undefined).map(([name]) => name)
  const zoneRulesets = zones.flatMap(([name, zone]) => [
    localZones.length > 0 && child(zone, 'default-firewall'),
    ...childEntries(zone, 'from')
      .filter(([source]) => localZones.includes(name) || localZones.includes(source))
      .map(([, source]) => child(source, 'firewall')),
  ])
  const names = zoneRulesets.map((names) => child(names, family === 'ipv6' ? 'ipv6-name' : 'name'))
  return Object.fromEntries(names.map((name, index) => [index, { 'jump-target': name }]))
}

/** Why VyOS would reject the rules or the default action of a ruleset: they
 * lead to something that doesn't exist, or do something that isn't possible
 * for the traffic that gets there. */
export function targetProblems(firewall: unknown, ref: RulesetRef): string[] {
  const rulesets = child(firewall, ref.family)
  const ruleset = get({ firewall }, rulesetPath(ref))
  const exists = (...path: string[]) => get(firewall, path) !== undefined
  const missing = (user: string, name: unknown) =>
    name !== undefined && !exists(ref.family, 'name', String(name))
      ? [`${user} jumps to the ruleset ${name}, which doesn't exist.`]
      : []
  const rules = childEntries(ruleset, 'rule')
  const problems = [
    ...rules.flatMap(([number, rule]) => {
      const flowtable = child(rule, 'offload-target')
      return child(rule, 'action') === 'offload' && flowtable !== undefined && !exists('flowtable', String(flowtable))
        ? [`Rule ${number} uses the flowtable ${flowtable}, which doesn't exist.`]
        : missing(`Rule ${number}`, child(rule, 'jump-target'))
    }),
    ...missing('The default action', child(ruleset, 'default-jump-target')),
  ]
  if (ref.kind !== 'custom') return problems

  const isReachedBy = (from: unknown[]) => reachable(rulesets, from, { active: true }).has(ref.id)
  const reachedFrom = (chains: string[]) => chains.filter((chain) => isReachedBy(chainRulesets(rulesets, chain)))
  if (ref.family === 'bridge') {
    const from = reachedFrom(['forward', 'output'])
    if (child(ruleset, 'default-action') === 'reject' && from.length > 0) {
      problems.push(`The default action reject isn't possible for traffic from ${from.join(' and ')}. Use drop.`)
    }
    return problems
  }
  const offloads = rules
    .filter(([, rule]) => child(rule, 'action') === 'offload' && child(rule, 'disable') === undefined)
    .map(([number]) => number)
  const others = [
    ...reachedFrom(['input', 'output', 'prerouting']),
    ...(isReachedBy([{ rule: localZoneJumps(firewall, ref.family) }]) ? ['the local zone'] : []),
  ]
  if (offloads.length > 0 && others.length > 0) {
    problems.push(
      `Only forwarded traffic can be offloaded (rule ${offloads.join(', ')}), but the ruleset also gets traffic from ${others.join(' and ')}.`,
    )
  }
  return problems
}

/** The custom rulesets that match the connection state of traffic from
 * `prerouting`, where VyOS doesn't know it yet: `invalid` matches all of it,
 * the other states none. */
export function untrackedStates(firewall: unknown, { kind, id, family }: RulesetRef): string[] {
  if (id !== 'prerouting' || kind === 'custom') return []
  const rulesets = child(firewall, family)
  return [...reachable(rulesets, chainRulesets(rulesets, id), { active: true })]
    .filter((name) =>
      childEntries(child(child(rulesets, 'name'), name), 'rule').some(([, rule]) => child(rule, 'state') !== undefined),
    )
    .sort()
}

/** Why VyOS would reject rules of a base ruleset that match the connection
 * state. `input` and `output` see the two directions of the same
 * connections, so they need tracking in both. */
export function conntrackProblems(firewall: unknown, { kind, id, family }: RulesetRef): string[] {
  if (kind !== 'base' || family === 'bridge') return []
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
  const uses = (node: unknown) => family !== 'bridge' && child(node, leaf) === id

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

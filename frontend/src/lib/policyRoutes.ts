import { fieldOps } from './configOps'
import { asArray, asString, child, childEntries, isFlagPresent } from './configTree'
import { parseRules, rulesetPath, type RulesetRef } from './firewallParse'
import type { RuleFormValues } from './firewallRuleForm'
import { FIREWALL_FAMILIES, type FirewallFamily, type FirewallRule } from './firewallTypes'
import { interfacesUnder } from './interfaceParse'
import { get } from './queuedRows'
import type { ConfigOp } from './vyosApi'

export interface PolicyRouteSettings {
  description: string
  interfaces: string[]
  defaultLog: boolean
}

/** Rules for the traffic that comes in through some interfaces. */
export interface PolicyRoute extends PolicyRouteSettings {
  family: FirewallFamily
  name: string
  rules: FirewallRule[]
}

export const policyRouteRef = ({ family, name }: Pick<PolicyRoute, 'family' | 'name'>): RulesetRef => ({
  kind: 'policy',
  family,
  id: name,
})

export const blankPolicyRoute = (): PolicyRouteSettings => ({ description: '', interfaces: [], defaultLog: false })

/** Reads the policy routes of both families from the configuration below
 * `policy`. */
export const parsePolicyRoutes = (policy: unknown): PolicyRoute[] =>
  FIREWALL_FAMILIES.flatMap((family) =>
    childEntries(policy, family === 'ipv6' ? 'route6' : 'route').map(([name, raw]) => ({
      family,
      name,
      description: asString(child(raw, 'description')) ?? '',
      interfaces: asArray(child(raw, 'interface')),
      defaultLog: isFlagPresent(raw, 'default-log'),
      rules: parseRules(family, raw),
    })),
  )

/** `before` is undefined for a new policy. */
export function policyRouteToOps(
  ref: RulesetRef,
  before: PolicyRouteSettings | undefined,
  after: PolicyRouteSettings,
): ConfigOp[] {
  const path = rulesetPath(ref)
  const ops = fieldOps<PolicyRouteSettings>(path, before ?? blankPolicyRoute(), after, {
    description: ['description'],
    interfaces: ['interface'],
    defaultLog: ['default-log'],
  })
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

/** Where a rule sends the traffic: '' for nothing. */
export const ruleTarget = ({ raw }: Pick<FirewallRule, 'raw'>) => ({
  table: asString(get(raw, ['set', 'table'])) ?? '',
  vrf: asString(get(raw, ['set', 'vrf'])) ?? '',
})

/** What sends traffic to a routing table, such as "policy route LAN". */
export function usersOfTable(policy: unknown, table: string): string[] {
  const uses = (rule: unknown) => get(rule, ['set', 'table']) === table
  const users = ([node, label]: [string, string]) =>
    childEntries(policy, node).flatMap(([name, raw]) =>
      childEntries(raw, 'rule').some(([, rule]) => uses(rule)) ? `${label} ${name}` : [],
    )
  const localRoutes = ([node, label]: [string, string]) =>
    childEntries(child(policy, node), 'rule').some(([, rule]) => uses(rule)) ? label : []
  return [
    ...users(['route', 'IPv4 policy route']),
    ...users(['route6', 'IPv6 policy route']),
    ...[localRoutes(['local-route', 'IPv4 local route']), localRoutes(['local-route6', 'IPv6 local route'])].flat(),
  ]
}

/** Whether the interfaces of a policy (`eth1.*` stands for all VLANs of eth1) cover traffic that comes in through
 * `name`, or through what runs over it. */
export function policyCovers(patterns: string[], name: string, interfaces: unknown): boolean {
  const matches = (pattern: string, other: string) =>
    pattern.endsWith('*') ? other.startsWith(pattern.slice(0, -1)) : pattern === other
  return interfacesUnder(name, interfaces).some((other) => patterns.some((pattern) => matches(pattern, other)))
}

export function deletePolicyWarning({ rules }: PolicyRoute): string | undefined {
  if (rules.length > 0) return `Its rules (${rules.length}) are deleted too. All traffic takes the normal route then.`
}

const MAIN = ['main', 'default']

/** Whether a rule uses the normal routes. With VRFs, traffic to the router
 * itself doesn't arrive with that: VyOS then looks for its own addresses only
 * after the tables of the rules. */
export const usesMainTable = ({ setTable, setVrf }: Pick<RuleFormValues, 'setTable' | 'setVrf'>) =>
  MAIN.includes(setTable.trim() || setVrf.trim())

/** Whether a rule sends traffic elsewhere without looking at its destination,
 * and no rule before it makes an exception: then it also catches what is for
 * the other networks of the router. */
export function catchesLocalNetworks(
  values: Pick<RuleFormValues, 'action' | 'setTable' | 'setVrf' | 'destination'>,
  number: string,
  rules: FirewallRule[],
): boolean {
  const target = values.setTable.trim() || values.setVrf.trim()
  if (!target || usesMainTable(values) || ['drop', 'reject'].includes(values.action)) return false
  const { address, addressGroup, networkGroup, domainGroup, countries, asNumbers, geoipInverse } = values.destination
  // Local networks are in no country.
  if (countries.length + asNumbers.length > 0 && !geoipInverse) return false
  if ([address, addressGroup, networkGroup, domainGroup].some((value) => value.trim())) return false
  return !rules.some((rule) => {
    const { table, vrf } = ruleTarget(rule)
    const isException = table || vrf ? MAIN.includes(table || vrf) : ['accept', 'return'].includes(rule.action ?? '')
    const hasDestination = ['address', 'group'].some((key) => get(rule.raw, ['destination', key]) !== undefined)
    return isException && hasDestination && !rule.disabled && Number(rule.number) < Number(number)
  })
}

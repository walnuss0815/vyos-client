import { asString, asStringArray, child, isRecord } from './configTree'
import type { LocalRouteFamily, LocalRouteRule } from './policyTypes'
import { compareNames } from './sortable'

// --- everything that is a named list of numbered rules --------------------

/** The nodes below `policy` with a named list of numbered rules. */
export type PolicyNode =
  | 'access-list'
  | 'access-list6'
  | 'prefix-list'
  | 'prefix-list6'
  | 'as-path-list'
  | 'community-list'
  | 'extcommunity-list'
  | 'large-community-list'
  | 'route-map'
  | 'access-list'
  | 'access-list6'

export interface PolicyEntry {
  name: string
  description: string
}

/** Where a rule is. */
export interface PolicyRule {
  /** The name of its list or route map. */
  list: string
  number: string
}

export const policyPath = (node: PolicyNode, name: string) => ['policy', node, name]
export const policyRulePath = (node: PolicyNode, { list, number }: PolicyRule) => [
  ...policyPath(node, list),
  'rule',
  number,
]

export function parsePolicyEntries(policy: unknown, node: PolicyNode): PolicyEntry[] {
  return entriesOf(child(policy, node))
    .map(([name, options]) => ({ name, description: asString(child(options, 'description')) ?? '' }))
    .sort((a, b) => compareNames(a.name, b.name))
}

/** The rules of all lists of one kind, by number. */
export function parsePolicyRules<R>(policy: unknown, node: PolicyNode, parse: (rule: unknown) => R): (R & PolicyRule)[] {
  return entriesOf(child(policy, node))
    .flatMap(([list, options]) =>
      entriesOf(child(options, 'rule')).map(([number, rule]) => ({ ...parse(rule), list, number })),
    )
    .sort((a, b) => Number(a.number) - Number(b.number))
}

function entriesOf(node: unknown): [string, unknown][] {
  return isRecord(node) ? Object.entries(node) : []
}

// --- local route -----------------------------------------------------

const localRouteNode = (family: LocalRouteFamily) => (family === 'ipv6' ? 'local-route6' : 'local-route')

export function localRouteRulePath(family: LocalRouteFamily, number: string): string[] {
  return ['policy', localRouteNode(family), 'rule', number]
}

export function parseLocalRoutes(policy: unknown, family: LocalRouteFamily): LocalRouteRule[] {
  return entriesOf(child(child(policy, localRouteNode(family)), 'rule'))
    .map(([number, raw]) => parseLocalRouteRule(family, number, raw))
    .sort((a, b) => Number(a.number) - Number(b.number))
}

function parseLocalRouteRule(family: LocalRouteFamily, number: string, raw: unknown): LocalRouteRule {
  const target = child(raw, 'set')
  const source = child(raw, 'source')
  const destination = child(raw, 'destination')
  return {
    family,
    number,
    protocol: asString(child(raw, 'protocol')),
    fwmark: asString(child(raw, 'fwmark')),
    sourceAddresses: asStringArray(child(source, 'address')),
    sourcePort: asString(child(source, 'port')),
    destinationAddresses: asStringArray(child(destination, 'address')),
    destinationPort: asString(child(destination, 'port')),
    inboundInterface: asString(child(raw, 'inbound-interface')),
    table: asString(child(target, 'table')),
    vrf: asString(child(target, 'vrf')),
  }
}

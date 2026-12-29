import type { NATConfig, NATMatch, NATRule, NATRuleKind, NATStaticRule } from './natTypes'
import { isRecord, asString, child, hasOtherKeys, isFlagPresent } from './configTree'

// --- rule matching (shared by source/destination NAT and, within a
// rule, by the rule's own source/destination match blocks) -------------

const GROUPS = ['address-group', 'network-group', 'port-group']

function parseMatch(kind: NATRuleKind, raw: unknown): NATMatch {
  const { isIpv6 } = natKind(kind)
  const address = natAddressLeaf(kind)
  const groupRoot = child(raw, 'group')
  return {
    address: asString(child(raw, address)),
    port: asString(child(raw, 'port')),
    addressGroup: asString(child(groupRoot, 'address-group')),
    networkGroup: asString(child(groupRoot, 'network-group')),
    portGroup: asString(child(groupRoot, 'port-group')),
    ...(isIpv6 && {
      macGroup: asString(child(groupRoot, 'mac-group')),
      domainGroup: asString(child(groupRoot, 'domain-group')),
    }),
    other:
      hasOtherKeys(raw, [address, 'port', 'group']) ||
      hasOtherKeys(groupRoot, isIpv6 ? [...GROUPS, 'mac-group', 'domain-group'] : GROUPS),
  }
}

function interfaceSegment(kind: NATRuleKind): 'outbound-interface' | 'inbound-interface' {
  return natKind(kind).side === 'source' ? 'outbound-interface' : 'inbound-interface'
}

function parseOtherTranslation(raw: unknown): NATRule['otherTranslation'] {
  if (child(child(raw, 'load-balance'), 'backend')) return 'load balancing'
  const redirect = child(child(raw, 'translation'), 'redirect')
  if (redirect && !child(redirect, 'port')) return 'redirect'
}

const KNOWN_RULE_KEYS = [
  'description',
  'destination',
  'disable',
  'exclude',
  'inbound-interface',
  'load-balance',
  'log',
  'outbound-interface',
  'protocol',
  'source',
  'translation',
]

function parseRule(kind: NATRuleKind, number: string, raw: unknown): NATRule {
  const translationRoot = child(raw, 'translation')
  return {
    kind,
    number,
    description: asString(child(raw, 'description')),
    interfaceName: asString(child(child(raw, interfaceSegment(kind)), 'name')),
    interfaceGroup: asString(child(child(raw, interfaceSegment(kind)), 'group')),
    otherConditions: hasOtherKeys(raw, KNOWN_RULE_KEYS),
    protocol: asString(child(raw, 'protocol')),
    source: parseMatch(kind, child(raw, 'source')),
    destination: parseMatch(kind, child(raw, 'destination')),
    translationAddress: asString(child(translationRoot, 'address')),
    translationPort: asString(child(translationRoot, 'port')),
    redirectPort:
      kind === 'destination' ? asString(child(child(translationRoot, 'redirect'), 'port')) : undefined,
    otherTranslation: parseOtherTranslation(raw),
    disabled: isFlagPresent(raw, 'disable'),
    exclude: isFlagPresent(raw, 'exclude'),
    log: isFlagPresent(raw, 'log'),
  }
}

/** The rules of one kind. `tree` is `nat` or `nat66`, see natKind. */
export function parseNATRules(kind: NATRuleKind, tree: unknown): NATRule[] {
  const ruleRoot = child(child(tree, natKind(kind).side), 'rule')
  if (!isRecord(ruleRoot)) return []
  return Object.entries(ruleRoot)
    .map(([number, raw]) => parseRule(kind, number, raw))
    .sort((a, b) => Number(a.number) - Number(b.number))
}

// --- static (1-to-1) rules -----------------------------------------------

function parseStaticRule(number: string, raw: unknown): NATStaticRule {
  return {
    number,
    description: asString(child(raw, 'description')),
    destinationAddress: asString(child(child(raw, 'destination'), 'address')),
    interfaceName: asString(child(raw, 'inbound-interface')),
    translationAddress: asString(child(child(raw, 'translation'), 'address')),
    log: isFlagPresent(raw, 'log'),
  }
}

function parseStaticRules(nat: unknown): NATStaticRule[] {
  const ruleRoot = child(child(nat, 'static'), 'rule')
  if (!isRecord(ruleRoot)) return []
  return Object.entries(ruleRoot)
    .map(([number, raw]) => parseStaticRule(number, raw))
    .sort((a, b) => Number(a.number) - Number(b.number))
}

// --- top level -------------------------------------------------------------

export function parseNATConfig(nat: unknown): NATConfig {
  return {
    sourceRules: parseNATRules('source', nat),
    destinationRules: parseNATRules('destination', nat),
    staticRules: parseStaticRules(nat),
  }
}

// --- kinds and paths ---------------------------------------------------

/** Where the rules of a kind are, and what messages call one of them. */
export function natKind(kind: NATRuleKind) {
  const isIpv6 = kind.endsWith('66')
  const side = kind.startsWith('source') ? 'source' : 'destination'
  return { isIpv6, root: isIpv6 ? 'nat66' : 'nat', side, name: `${side} NAT${isIpv6 ? '66' : ''} rule` } as const
}

/** Source rules of NAT66 only match whole prefixes. */
export const natAddressLeaf = (kind: NATRuleKind) => (kind === 'source66' ? 'prefix' : 'address')

export function natRulePath(kind: NATRuleKind, number: string, ...rest: string[]): string[] {
  const { root, side } = natKind(kind)
  return [root, side, 'rule', number, ...rest]
}

export function natRuleInterfacePath(kind: NATRuleKind, number: string, ...rest: string[]): string[] {
  return natRulePath(kind, number, interfaceSegment(kind), ...rest)
}

export function natStaticRulePath(number: string, ...rest: string[]): string[] {
  return ['nat', 'static', 'rule', number, ...rest]
}

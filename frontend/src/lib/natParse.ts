import type { NATConfig, NATMatch, NATRule, NATRuleKind, NATStaticRule } from './natTypes'
import { isRecord, asString, child, hasOtherKeys, isFlagPresent } from './configTree'

// --- rule matching (shared by source/destination NAT and, within a
// rule, by the rule's own source/destination match blocks) -------------

function parseMatch(raw: unknown): NATMatch {
  const groupRoot = child(raw, 'group')
  return {
    address: asString(child(raw, 'address')),
    port: asString(child(raw, 'port')),
    addressGroup: asString(child(groupRoot, 'address-group')),
    networkGroup: asString(child(groupRoot, 'network-group')),
    portGroup: asString(child(groupRoot, 'port-group')),
    other:
      hasOtherKeys(raw, ['address', 'port', 'group']) ||
      hasOtherKeys(groupRoot, ['address-group', 'network-group', 'port-group']),
  }
}

function interfaceSegment(kind: NATRuleKind): 'outbound-interface' | 'inbound-interface' {
  return kind === 'source' ? 'outbound-interface' : 'inbound-interface'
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
    source: parseMatch(child(raw, 'source')),
    destination: parseMatch(child(raw, 'destination')),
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

function parseRules(kind: NATRuleKind, root: unknown): NATRule[] {
  const ruleRoot = child(root, 'rule')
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
    sourceRules: parseRules('source', child(nat, 'source')),
    destinationRules: parseRules('destination', child(nat, 'destination')),
    staticRules: parseStaticRules(nat),
  }
}

// --- path builders -----------------------------------------------------

export function natRulePath(kind: NATRuleKind, number: string, ...rest: string[]): string[] {
  return ['nat', kind, 'rule', number, ...rest]
}

export function natRuleInterfacePath(kind: NATRuleKind, number: string, ...rest: string[]): string[] {
  return natRulePath(kind, number, interfaceSegment(kind), ...rest)
}

export function natStaticRulePath(number: string, ...rest: string[]): string[] {
  return ['nat', 'static', 'rule', number, ...rest]
}

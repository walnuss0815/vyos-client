import { natAddressLeaf, natKind, natRuleInterfacePath, natRulePath } from './natParse'
import type { NATMatch, NATRule, NATRuleKind } from './natTypes'
import type { ConfigOp } from './vyosApi'

export interface NATMatchFormValues {
  address: string
  port: string
  addressGroup: string
  networkGroup: string
  portGroup: string
  /** Only for NAT66. */
  macGroup: string
  domainGroup: string
}

export interface NATRuleFormValues {
  description: string
  interfaceName: string
  protocol: string
  source: NATMatchFormValues
  destination: NATMatchFormValues
  /** Source rules only - blank (and not shown/edited) for destination
   * rules. Accepts the literal string 'masquerade'. */
  translationAddress: string
  translationPort: string
  /** Destination rules only - blank (and not shown/edited) for
   * source rules. */
  redirectPort: string
  disabled: boolean
  exclude: boolean
  log: boolean
}

function blankMatch(): NATMatchFormValues {
  return { address: '', port: '', addressGroup: '', networkGroup: '', portGroup: '', macGroup: '', domainGroup: '' }
}

export function blankRuleFormValues(): NATRuleFormValues {
  return {
    description: '',
    interfaceName: '',
    protocol: '',
    source: blankMatch(),
    destination: blankMatch(),
    translationAddress: '',
    translationPort: '',
    redirectPort: '',
    disabled: false,
    exclude: false,
    log: false,
  }
}

function matchToFormValues(match: NATMatch): NATMatchFormValues {
  return {
    address: match.address ?? '',
    port: match.port ?? '',
    addressGroup: match.addressGroup ?? '',
    networkGroup: match.networkGroup ?? '',
    portGroup: match.portGroup ?? '',
    macGroup: match.macGroup ?? '',
    domainGroup: match.domainGroup ?? '',
  }
}

export function ruleToFormValues(rule: NATRule): NATRuleFormValues {
  return {
    description: rule.description ?? '',
    interfaceName: rule.interfaceName ?? '',
    protocol: rule.protocol ?? '',
    source: matchToFormValues(rule.source),
    destination: matchToFormValues(rule.destination),
    translationAddress: rule.translationAddress ?? '',
    translationPort: rule.translationPort ?? '',
    redirectPort: rule.redirectPort ?? '',
    disabled: rule.disabled,
    exclude: rule.exclude,
    log: rule.log,
  }
}

/** Stands for the name that natAddressLeaf returns. */
const ADDRESS = '<address>'

interface ScalarField {
  get: (v: NATRuleFormValues) => string
  segments: string[]
  /** What to delete if the field is cleared, if not just the field. */
  clears?: string[]
}

const SCALAR_FIELDS: ScalarField[] = [
  { get: (v) => v.description, segments: ['description'] },
  { get: (v) => v.protocol, segments: ['protocol'] },
  { get: (v) => v.source.address, segments: ['source', ADDRESS] },
  { get: (v) => v.source.port, segments: ['source', 'port'] },
  { get: (v) => v.source.addressGroup, segments: ['source', 'group', 'address-group'] },
  { get: (v) => v.source.networkGroup, segments: ['source', 'group', 'network-group'] },
  { get: (v) => v.source.portGroup, segments: ['source', 'group', 'port-group'] },
  { get: (v) => v.source.macGroup, segments: ['source', 'group', 'mac-group'] },
  { get: (v) => v.source.domainGroup, segments: ['source', 'group', 'domain-group'] },
  { get: (v) => v.destination.address, segments: ['destination', ADDRESS] },
  { get: (v) => v.destination.port, segments: ['destination', 'port'] },
  { get: (v) => v.destination.addressGroup, segments: ['destination', 'group', 'address-group'] },
  { get: (v) => v.destination.networkGroup, segments: ['destination', 'group', 'network-group'] },
  { get: (v) => v.destination.portGroup, segments: ['destination', 'group', 'port-group'] },
  { get: (v) => v.destination.macGroup, segments: ['destination', 'group', 'mac-group'] },
  { get: (v) => v.destination.domainGroup, segments: ['destination', 'group', 'domain-group'] },
  { get: (v) => v.translationAddress, segments: ['translation', 'address'] },
  { get: (v) => v.translationPort, segments: ['translation', 'port'] },
  { get: (v) => v.redirectPort, segments: ['translation', 'redirect', 'port'], clears: ['translation', 'redirect'] },
]

interface FlagField {
  get: (v: NATRuleFormValues) => boolean
  segments: string[]
}

const FLAG_FIELDS: FlagField[] = [
  { get: (v) => v.disabled, segments: ['disable'] },
  { get: (v) => v.exclude, segments: ['exclude'] },
  { get: (v) => v.log, segments: ['log'] },
]

/**
 * Diffs `before` (the rule as last fetched, or undefined when
 * creating a new rule) against `values`, same approach as
 * firewallRuleForm.ts's ruleFormToOps. `interfaceName` is handled
 * separately from SCALAR_FIELDS since its path's node name
 * (outbound-interface vs inbound-interface) depends on `kind` - see
 * natRuleInterfacePath.
 *
 * Clearing the interface or the redirect port deletes the node around it:
 * VyOS can't commit an empty interface node, and an empty redirect node
 * still redirects. A NAT66 rule is also rejected with an empty translation.
 */
export function ruleFormToOps(
  kind: NATRuleKind,
  ruleNumber: string,
  before: NATRule | undefined,
  values: NATRuleFormValues,
): ConfigOp[] {
  const beforeValues = before ? ruleToFormValues(before) : blankRuleFormValues()
  const ops: ConfigOp[] = []
  const isTranslated = (v: NATRuleFormValues) => !!(v.translationAddress.trim() || v.translationPort.trim())
  const endsTranslation = natKind(kind).isIpv6 && isTranslated(beforeValues) && !isTranslated(values)

  for (const field of SCALAR_FIELDS) {
    const oldValue = field.get(beforeValues)
    const newValue = field.get(values).trim()
    if (oldValue === newValue || (endsTranslation && field.segments[0] === 'translation')) continue
    const segments = field.segments.map((segment) => (segment === ADDRESS ? natAddressLeaf(kind) : segment))
    if (newValue === '') ops.push({ op: 'delete', path: natRulePath(kind, ruleNumber, ...(field.clears ?? segments)) })
    else ops.push({ op: 'set', path: natRulePath(kind, ruleNumber, ...segments), value: newValue })
  }
  if (endsTranslation) ops.push({ op: 'delete', path: natRulePath(kind, ruleNumber, 'translation') })

  const interfaceName = values.interfaceName.trim()
  if (beforeValues.interfaceName !== interfaceName) {
    if (interfaceName === '') ops.push({ op: 'delete', path: natRuleInterfacePath(kind, ruleNumber) })
    else ops.push({ op: 'set', path: natRuleInterfacePath(kind, ruleNumber, 'name'), value: interfaceName })
  }

  for (const field of FLAG_FIELDS) {
    const oldValue = field.get(beforeValues)
    const newValue = field.get(values)
    if (oldValue === newValue) continue
    const path = natRulePath(kind, ruleNumber, ...field.segments)
    ops.push(newValue ? { op: 'set', path } : { op: 'delete', path })
  }

  return ops
}

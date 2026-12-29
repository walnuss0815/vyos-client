import { entryOps, fieldOps, multiValueDiffOps } from './configOps'
import { natAddressLeaf, natKind, natRuleInterfacePath, natRulePath } from './natParse'
import type { NATBackend, NATMatch, NATRule, NATRuleKind } from './natTypes'
import type { ConfigOp } from './vyosApi'

export interface NATMatchFormValues {
  address: string
  port: string
  addressGroup: string
  networkGroup: string
  portGroup: string
  macGroup: string
  domainGroup: string
  /** Only for IPv4. */
  fqdn: string
}

export interface NATRuleFormValues {
  description: string
  interfaceName: string
  /** This and everything else that NAT66 doesn't have stays blank there. */
  interfaceGroup: string
  packetType: string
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
  addressMapping: string
  portMapping: string
  backends: NATBackend[]
  hash: string[]
  disabled: boolean
  exclude: boolean
  log: boolean
}

function blankMatch(): NATMatchFormValues {
  return { address: '', port: '', addressGroup: '', networkGroup: '', portGroup: '', macGroup: '', domainGroup: '', fqdn: '' }
}

export function blankRuleFormValues(): NATRuleFormValues {
  return {
    description: '',
    interfaceName: '',
    interfaceGroup: '',
    packetType: '',
    protocol: '',
    source: blankMatch(),
    destination: blankMatch(),
    translationAddress: '',
    translationPort: '',
    redirectPort: '',
    addressMapping: '',
    portMapping: '',
    backends: [],
    hash: [],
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
    fqdn: match.fqdn ?? '',
  }
}

export function ruleToFormValues(rule: NATRule): NATRuleFormValues {
  return {
    description: rule.description ?? '',
    interfaceName: rule.interfaceName ?? '',
    interfaceGroup: rule.interfaceGroup ?? '',
    packetType: rule.packetType ?? '',
    protocol: rule.protocol ?? '',
    source: matchToFormValues(rule.source),
    destination: matchToFormValues(rule.destination),
    translationAddress: rule.translationAddress ?? '',
    translationPort: rule.translationPort ?? '',
    redirectPort: rule.redirectPort ?? '',
    addressMapping: rule.addressMapping ?? '',
    portMapping: rule.portMapping ?? '',
    backends: rule.backends,
    hash: rule.hash,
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
  { get: (v) => v.packetType, segments: ['packet-type'] },
  { get: (v) => v.source.address, segments: ['source', ADDRESS] },
  { get: (v) => v.source.port, segments: ['source', 'port'] },
  { get: (v) => v.source.addressGroup, segments: ['source', 'group', 'address-group'] },
  { get: (v) => v.source.networkGroup, segments: ['source', 'group', 'network-group'] },
  { get: (v) => v.source.portGroup, segments: ['source', 'group', 'port-group'] },
  { get: (v) => v.source.macGroup, segments: ['source', 'group', 'mac-group'] },
  { get: (v) => v.source.domainGroup, segments: ['source', 'group', 'domain-group'] },
  { get: (v) => v.source.fqdn, segments: ['source', 'fqdn'] },
  { get: (v) => v.destination.address, segments: ['destination', ADDRESS] },
  { get: (v) => v.destination.port, segments: ['destination', 'port'] },
  { get: (v) => v.destination.addressGroup, segments: ['destination', 'group', 'address-group'] },
  { get: (v) => v.destination.networkGroup, segments: ['destination', 'group', 'network-group'] },
  { get: (v) => v.destination.portGroup, segments: ['destination', 'group', 'port-group'] },
  { get: (v) => v.destination.macGroup, segments: ['destination', 'group', 'mac-group'] },
  { get: (v) => v.destination.domainGroup, segments: ['destination', 'group', 'domain-group'] },
  { get: (v) => v.destination.fqdn, segments: ['destination', 'fqdn'] },
  { get: (v) => v.translationAddress, segments: ['translation', 'address'] },
  { get: (v) => v.translationPort, segments: ['translation', 'port'] },
  { get: (v) => v.redirectPort, segments: ['translation', 'redirect', 'port'], clears: ['translation', 'redirect'] },
  { get: (v) => v.addressMapping, segments: ['translation', 'options', 'address-mapping'] },
  { get: (v) => v.portMapping, segments: ['translation', 'options', 'port-mapping'] },
]

/** Without its last backend, nothing of the load balancing is left. */
function balanceOps(path: string[], before: NATRuleFormValues, after: NATRuleFormValues): ConfigOp[] {
  if (before.backends.length > 0 && after.backends.length === 0) return [{ op: 'delete', path }]
  return [
    ...entryOps({
      path: [...path, 'backend'],
      id: 'address',
      before: before.backends,
      after: after.backends,
      blank: { weight: '' },
      fields: { weight: ['weight'] },
    }),
    ...multiValueDiffOps([...path, 'hash'], before.hash, after.hash),
  ]
}

/** Weights that add up to 100 and are as equal as possible. */
export function evenWeights(backends: NATBackend[]): NATBackend[] {
  const count = backends.length
  return backends.map((backend, i) => ({ ...backend, weight: String(Math.floor(100 / count) + (i < 100 % count ? 1 : 0)) }))
}

export const weightSum = (backends: NATBackend[]) => backends.reduce((sum, { weight }) => sum + Number(weight), 0)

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
 * firewallRuleForm.ts's ruleFormToOps. The interface is handled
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

  const interfaceOf = ({ interfaceName, interfaceGroup }: NATRuleFormValues) => ({ interfaceName, interfaceGroup })
  ops.push(
    ...fieldOps(
      natRuleInterfacePath(kind, ruleNumber),
      interfaceOf(beforeValues),
      interfaceOf(values),
      { interfaceName: ['name'], interfaceGroup: ['group'] },
      [[]],
    ),
    ...balanceOps(natRulePath(kind, ruleNumber, 'load-balance'), beforeValues, values),
  )

  for (const field of FLAG_FIELDS) {
    const oldValue = field.get(beforeValues)
    const newValue = field.get(values)
    if (oldValue === newValue) continue
    const path = natRulePath(kind, ruleNumber, ...field.segments)
    ops.push(newValue ? { op: 'set', path } : { op: 'delete', path })
  }

  return ops
}

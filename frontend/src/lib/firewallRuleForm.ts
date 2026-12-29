import { fieldOps, multiValueDiffOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, isRecord } from './configTree'
import { BLANK_MATCH, hasOtherOptions, matchPaths, rulePath, rulesetPath, type RulesetRef } from './firewallParse'
import type { FirewallRule, MatchFormValues, RuleFamily } from './firewallTypes'
import { applyOp, get, groupOf, startsWith } from './queuedRows'
import type { ConfigOp } from './vyosApi'
import type { PendingChange } from '../store/pendingChanges'

// --- what a rule can have ---------------------------------------------

/** The options of a rule besides its source and destination. */
interface RuleOptions {
  action: string
  jumpTarget: string
  /** The flowtable. */
  offloadTarget: string
  queue: string
  queueOptions: string[]
  synproxyMss: string
  synproxyWindowScale: string
  protocol: string
  description: string
  disabled: boolean

  state: string[]
  inboundInterface: string
  inboundInterfaceGroup: string
  outboundInterface: string
  outboundInterfaceGroup: string

  // Only in a bridge rule.
  ethernetType: string
  vlanId: string
  vlanPriority: string
  vlanEthernetType: string

  limitRate: string
  limitBurst: string
  recentCount: string
  recentTime: string
  startDate: string
  startTime: string
  stopDate: string
  stopTime: string
  /** As VyOS has it, see weekdaysOf. */
  weekdays: string

  /** ICMPv6 in an IPv6 rule. A bridge rule has the fields for both. */
  icmpTypeName: string
  icmpType: string
  icmpCode: string
  icmpv6TypeName: string
  icmpv6Type: string
  icmpv6Code: string
  tcpMss: string

  /** The hop limit in an IPv6 rule. A bridge rule has the fields for both. */
  ttlEqual: string
  ttlAbove: string
  ttlBelow: string
  hopLimitEqual: string
  hopLimitAbove: string
  hopLimitBelow: string
  packetLength: string[]
  packetLengthExclude: string[]
  dscp: string[]
  dscpExclude: string[]
  packetType: string
  laterFragments: boolean
  noLaterFragments: boolean
  mark: string
  connectionMark: string[]

  ipsecIn: boolean
  noIpsecIn: boolean
  ipsecOut: boolean
  noIpsecOut: boolean
  natStatus: string
  conntrackHelper: string[]
  routeLookup: string[]
  routeType: string

  greVersion: string
  greKey: Secret
  greInnerProtocol: string
  // VyOS has the flag itself for "set", and `unset` below it for the opposite.
  greHasKey: boolean
  greHasNoKey: boolean
  greHasChecksum: boolean
  greHasNoChecksum: boolean
  greHasSequence: boolean
  greHasNoSequence: boolean

  setMark: string
  setConnectionMark: string
  setDscp: string
  setTcpMss: string
  setTtl: string
  setHopLimit: string
  setTable: string
  setVrf: string

  addSourceTo: string
  addSourceFor: string
  addDestinationTo: string
  addDestinationFor: string

  log: boolean
  logLevel: string
  logGroup: string
  logSnapshotLength: string
  logQueueThreshold: string
  lastUsed: boolean
}

/** The state of the form of a rule. */
export interface RuleFormValues extends RuleOptions {
  source: MatchFormValues
  destination: MatchFormValues
  /** The TCP flags that have to be set, and those that must not be. */
  tcpFlags: string[]
  tcpFlagsUnset: string[]
}

const BLANK_OPTIONS: RuleOptions = {
  action: '',
  jumpTarget: '',
  offloadTarget: '',
  queue: '',
  queueOptions: [],
  synproxyMss: '',
  synproxyWindowScale: '',
  protocol: '',
  description: '',
  disabled: false,
  state: [],
  inboundInterface: '',
  inboundInterfaceGroup: '',
  outboundInterface: '',
  outboundInterfaceGroup: '',
  ethernetType: '',
  vlanId: '',
  vlanPriority: '',
  vlanEthernetType: '',
  limitRate: '',
  limitBurst: '',
  recentCount: '',
  recentTime: '',
  startDate: '',
  startTime: '',
  stopDate: '',
  stopTime: '',
  weekdays: '',
  icmpTypeName: '',
  icmpType: '',
  icmpCode: '',
  icmpv6TypeName: '',
  icmpv6Type: '',
  icmpv6Code: '',
  tcpMss: '',
  ttlEqual: '',
  ttlAbove: '',
  ttlBelow: '',
  hopLimitEqual: '',
  hopLimitAbove: '',
  hopLimitBelow: '',
  packetLength: [],
  packetLengthExclude: [],
  dscp: [],
  dscpExclude: [],
  packetType: '',
  laterFragments: false,
  noLaterFragments: false,
  mark: '',
  connectionMark: [],
  ipsecIn: false,
  noIpsecIn: false,
  ipsecOut: false,
  noIpsecOut: false,
  natStatus: '',
  conntrackHelper: [],
  routeLookup: [],
  routeType: '',
  greVersion: '',
  greKey: undefined,
  greInnerProtocol: '',
  greHasKey: false,
  greHasNoKey: false,
  greHasChecksum: false,
  greHasNoChecksum: false,
  greHasSequence: false,
  greHasNoSequence: false,
  setMark: '',
  setConnectionMark: '',
  setDscp: '',
  setTcpMss: '',
  setTtl: '',
  setHopLimit: '',
  setTable: '',
  setVrf: '',
  addSourceTo: '',
  addSourceFor: '',
  addDestinationTo: '',
  addDestinationFor: '',
  log: false,
  logLevel: '',
  logGroup: '',
  logSnapshotLength: '',
  logQueueThreshold: '',
  lastUsed: false,
}

export const blankRuleFormValues = (): RuleFormValues => ({
  ...BLANK_OPTIONS,
  source: { ...BLANK_MATCH },
  destination: { ...BLANK_MATCH },
  tcpFlags: [],
  tcpFlagsUnset: [],
})

export const LOG_LEVELS = ['emerg', 'alert', 'crit', 'err', 'warn', 'notice', 'info', 'debug']

export const GRE_KEY_PATH = ['gre', 'key']

/** Whether a rule has conditions that need the protocol gre. `hasKey` tells
 * whether it has a key now, which isn't in the form. */
export function usesGre(values: RuleFormValues, hasKey: boolean): boolean {
  const { greKey, greVersion, greInnerProtocol, greHasKey, greHasChecksum, greHasSequence } = values
  const willHaveKey = greKey === undefined ? hasKey : !!greKey
  return willHaveKey || !!greVersion || !!greInnerProtocol.trim() || greHasKey || greHasChecksum || greHasSequence
}

type OptionPaths = FieldPaths<RuleOptions>
type BridgeOption =
  | `vlan${string}`
  | `icmpv6${string}`
  | `hopLimit${string}`
  | 'ethernetType'
  | 'setHopLimit'

const BRIDGE_PATHS: Pick<OptionPaths, Extract<keyof OptionPaths, BridgeOption>> = {
  ethernetType: ['ethernet-type'],
  vlanId: ['vlan', 'id'],
  vlanPriority: ['vlan', 'priority'],
  vlanEthernetType: ['vlan', 'ethernet-type'],
  icmpv6TypeName: ['icmpv6', 'type-name'],
  icmpv6Type: ['icmpv6', 'type'],
  icmpv6Code: ['icmpv6', 'code'],
  hopLimitEqual: ['hop-limit', 'eq'],
  hopLimitAbove: ['hop-limit', 'gt'],
  hopLimitBelow: ['hop-limit', 'lt'],
  setHopLimit: ['set', 'hop-limit'],
}

function optionPaths(family: RuleFamily): Omit<OptionPaths, keyof typeof BRIDGE_PATHS> {
  const icmp = family === 'ipv6' ? 'icmpv6' : 'icmp'
  const ttl = family === 'ipv6' ? 'hop-limit' : 'ttl'
  return {
    action: ['action'],
    jumpTarget: ['jump-target'],
    offloadTarget: ['offload-target'],
    queue: ['queue'],
    queueOptions: ['queue-options'],
    synproxyMss: ['synproxy', 'tcp', 'mss'],
    synproxyWindowScale: ['synproxy', 'tcp', 'window-scale'],
    protocol: ['protocol'],
    description: ['description'],
    disabled: ['disable'],
    state: ['state'],
    inboundInterface: ['inbound-interface', 'name'],
    inboundInterfaceGroup: ['inbound-interface', 'group'],
    outboundInterface: ['outbound-interface', 'name'],
    outboundInterfaceGroup: ['outbound-interface', 'group'],
    limitRate: ['limit', 'rate'],
    limitBurst: ['limit', 'burst'],
    recentCount: ['recent', 'count'],
    recentTime: ['recent', 'time'],
    startDate: ['time', 'startdate'],
    startTime: ['time', 'starttime'],
    stopDate: ['time', 'stopdate'],
    stopTime: ['time', 'stoptime'],
    weekdays: ['time', 'weekdays'],
    icmpTypeName: [icmp, 'type-name'],
    icmpType: [icmp, 'type'],
    icmpCode: [icmp, 'code'],
    tcpMss: ['tcp', 'mss'],
    ttlEqual: [ttl, 'eq'],
    ttlAbove: [ttl, 'gt'],
    ttlBelow: [ttl, 'lt'],
    packetLength: ['packet-length'],
    packetLengthExclude: ['packet-length-exclude'],
    dscp: ['dscp'],
    dscpExclude: ['dscp-exclude'],
    packetType: ['packet-type'],
    laterFragments: ['fragment', 'match-frag'],
    noLaterFragments: ['fragment', 'match-non-frag'],
    mark: ['mark'],
    connectionMark: ['connection-mark'],
    ipsecIn: ['ipsec', 'match-ipsec-in'],
    noIpsecIn: ['ipsec', 'match-none-in'],
    ipsecOut: ['ipsec', 'match-ipsec-out'],
    noIpsecOut: ['ipsec', 'match-none-out'],
    natStatus: ['connection-status', 'nat'],
    conntrackHelper: ['conntrack-helper'],
    routeLookup: ['fib', 'lookup'],
    routeType: ['fib', 'match', 'route-type'],
    greVersion: ['gre', 'version'],
    greKey: GRE_KEY_PATH,
    greInnerProtocol: ['gre', 'inner-proto'],
    greHasNoKey: ['gre', 'flags', 'key', 'unset'],
    greHasKey: ['gre', 'flags', 'key'],
    greHasNoChecksum: ['gre', 'flags', 'checksum', 'unset'],
    greHasChecksum: ['gre', 'flags', 'checksum'],
    greHasNoSequence: ['gre', 'flags', 'sequence', 'unset'],
    greHasSequence: ['gre', 'flags', 'sequence'],
    setMark: ['set', 'mark'],
    setConnectionMark: ['set', 'connection-mark'],
    setDscp: ['set', 'dscp'],
    setTcpMss: ['set', 'tcp-mss'],
    setTtl: ['set', ttl],
    setTable: ['set', 'table'],
    setVrf: ['set', 'vrf'],
    addSourceTo: ['add-address-to-group', 'source-address', 'address-group'],
    addSourceFor: ['add-address-to-group', 'source-address', 'timeout'],
    addDestinationTo: ['add-address-to-group', 'destination-address', 'address-group'],
    addDestinationFor: ['add-address-to-group', 'destination-address', 'timeout'],
    log: ['log'],
    logLevel: ['log-options', 'level'],
    logGroup: ['log-options', 'group'],
    logSnapshotLength: ['log-options', 'snapshot-length'],
    logQueueThreshold: ['log-options', 'queue-threshold'],
    lastUsed: ['last-used'],
  }
}

// Without those that only a bridge rule has, their values are never set.
const OPTION_PATHS = {
  ipv4: optionPaths('ipv4') as OptionPaths,
  ipv6: optionPaths('ipv6') as OptionPaths,
  bridge: { ...optionPaths('bridge'), ...BRIDGE_PATHS },
}

function byNode(paths: OptionPaths) {
  const nodes = new Map<string, [string, string[]][]>()
  for (const [option, path] of Object.entries(paths)) nodes.set(path[0], [...(nodes.get(path[0]) ?? []), [option, path]])
  return nodes
}
const PATHS_BY_NODE = {
  ipv4: byNode(OPTION_PATHS.ipv4),
  ipv6: byNode(OPTION_PATHS.ipv6),
  bridge: byNode(OPTION_PATHS.bridge),
}

/** The paths of the options that a rule can have in the nodes that it has.
 * Looking at all of them is slow with thousands of rules. */
const usedPaths = (family: RuleFamily, raw: unknown) =>
  Object.keys(isRecord(raw) ? raw : {}).flatMap((node) => PATHS_BY_NODE[family].get(node) ?? [])

const TCP_FLAGS_PATH = ['tcp', 'flags']
const TCP_FLAGS_UNSET_PATH = ['tcp', 'flags', 'not']

/** What only one action can have. VyOS rejects or ignores it with any other. */
const ACTION_OPTIONS: Record<string, Partial<RuleOptions>> = {
  jump: { jumpTarget: '' },
  offload: { offloadTarget: '' },
  queue: { queue: '', queueOptions: [] },
  synproxy: { synproxyMss: '', synproxyWindowScale: '' },
}
const LOG_OPTIONS: Partial<RuleOptions> = { logLevel: '', logGroup: '', logSnapshotLength: '', logQueueThreshold: '' }

type RuleOption = keyof RuleOptions | keyof MatchFormValues

/** What the rules of a ruleset or policy can do. */
export interface RuleAbilities {
  isPolicy: boolean
  /** Whether the traffic isn't tracked yet. */
  isRaw: boolean
  actions: string[]
  /** Whether VyOS has the option here. */
  has: (option: RuleOption) => boolean
}

const FIREWALL_ACTIONS = ['accept', 'drop', 'reject', 'continue', 'jump', 'queue', 'return']
const BRIDGE_ACTIONS = FIREWALL_ACTIONS.filter((action) => action !== 'reject')
const PACKET_CHANGES: RuleOption[] = ['setMark', 'setConnectionMark', 'setDscp', 'setTcpMss', 'setTtl']
/** What needs to know the connection of a packet. */
const TRACKED: RuleOption[] = ['state', 'connectionMark', 'natStatus', 'conntrackHelper']
const NOT_IN_RAW: RuleOption[] = [...TRACKED, 'mark', 'packetLength', 'packetType', 'greVersion', 'remoteGroup']
const NOT_IN_BRIDGE: RuleOption[] = [
  'recentCount',
  'conntrackHelper',
  'routeLookup',
  'greVersion',
  // VyOS accepts them in the configuration, but then can't load the rules.
  'ipsecIn',
  'ipsecOut',
  'fqdn',
  'countries',
  'domainGroup',
  'remoteGroup',
  'dynamicGroup',
  'addSourceTo',
]
const ONLY_POLICY: RuleOption[] = ['setTable', 'setVrf']
const NOT_IN_POLICY: RuleOption[] = [
  'inboundInterface',
  'outboundInterface',
  // VyOS accepts it in the configuration, but then can't load the rules.
  'recentCount',
  'natStatus',
  'conntrackHelper',
  'routeLookup',
  'greVersion',
  'setTtl',
  'logLevel',
  'lastUsed',
  'fqdn',
  'addressMask',
  'macAddressMask',
  'remoteGroup',
  'dynamicGroup',
  'addSourceTo',
]

/** Of options that only exist together, the first stands for all of them. */
export function ruleAbilities({ kind, id, family }: RulesetRef): RuleAbilities {
  const without = (options: RuleOption[]) => (option: RuleOption) => !options.includes(option)
  if (kind === 'policy') {
    return {
      isPolicy: true,
      isRaw: false,
      actions: ['accept', 'drop', 'reject', 'return'],
      // For ICMPv6, `type` takes the name or the number.
      has: without(family === 'ipv6' ? [...NOT_IN_POLICY, 'icmpTypeName', 'icmpCode'] : NOT_IN_POLICY),
    }
  }
  const isChain = (chain: string) => kind !== 'custom' && id === chain
  const isIncoming = isChain('input') || isChain('prerouting')
  const direction: RuleOption[] = [
    ...(isIncoming ? (['outboundInterface', 'ipsecOut'] satisfies RuleOption[]) : []),
    ...(isChain('input') ? PACKET_CHANGES : []),
    ...(isChain('output') ? (['inboundInterface', 'ipsecIn'] satisfies RuleOption[]) : []),
  ]
  if (family === 'bridge') {
    const isPrerouting = isChain('prerouting')
    return {
      isPolicy: false,
      isRaw: isPrerouting,
      actions: isPrerouting ? [...FIREWALL_ACTIONS, 'notrack'] : BRIDGE_ACTIONS,
      has: without([
        ...ONLY_POLICY,
        ...NOT_IN_BRIDGE,
        ...direction,
        ...(kind === 'custom' ? PACKET_CHANGES : []),
        ...(isPrerouting ? [...TRACKED, 'setConnectionMark' as const] : []),
      ]),
    }
  }
  if (kind === 'raw') {
    return {
      isPolicy: false,
      isRaw: true,
      // VyOS has the action jump for output too, but no place for its target.
      actions: [...FIREWALL_ACTIONS, 'notrack'].filter((action) => action !== 'jump' || id === 'prerouting'),
      has: without([
        ...ONLY_POLICY,
        ...NOT_IN_RAW,
        ...direction,
        // Only a packet with a connection keeps the mark.
        'setConnectionMark',
        ...(family === 'ipv4' ? (['dynamicGroup'] satisfies RuleOption[]) : []),
        // What the router sends has no MAC address and isn't split up yet.
        ...(id === 'output' ? (['macAddress', 'laterFragments'] satisfies RuleOption[]) : []),
      ]),
    }
  }
  const canOffload = kind === 'custom' || isChain('forward')
  return {
    isPolicy: false,
    isRaw: false,
    actions: [...FIREWALL_ACTIONS, ...(canOffload ? ['offload'] : []), ...(isChain('output') ? [] : ['synproxy'])],
    has: without([...ONLY_POLICY, ...direction]),
  }
}

// --- reading and writing ----------------------------------------------

export function readRule(family: RuleFamily, raw: unknown): RuleFormValues {
  const flagsAt = (path: string[]) => {
    const flags = get(raw, path)
    return isRecord(flags) ? Object.keys(flags).filter((flag) => flag !== 'not') : []
  }
  return {
    ...readFields(raw, BLANK_OPTIONS, Object.fromEntries(usedPaths(family, raw)) as OptionPaths),
    source: readFields(child(raw, 'source'), BLANK_MATCH, matchPaths(family)),
    destination: readFields(child(raw, 'destination'), BLANK_MATCH, matchPaths(family)),
    tcpFlags: flagsAt(TCP_FLAGS_PATH),
    tcpFlagsUnset: flagsAt(TCP_FLAGS_UNSET_PATH),
  }
}

export const ruleToFormValues = ({ family, raw }: FirewallRule) => readRule(family, raw)

/** Whether a rule has conditions that the form doesn't show, besides those of
 * its source and destination. */
export function hasOtherRuleConditions({ family, raw }: Pick<FirewallRule, 'family' | 'raw'>): boolean {
  return hasOtherOptions(raw, [
    ...usedPaths(family, raw).map(([, path]) => path),
    TCP_FLAGS_PATH,
    ['source'],
    ['destination'],
  ])
}

/** VyOS rejects a rule in which one of these is empty. Inner nodes first. */
const NODES = [
  ['source', 'group'],
  ['source', 'geoip'],
  ['source'],
  ['destination', 'group'],
  ['destination', 'geoip'],
  ['destination'],
  ['add-address-to-group', 'source-address'],
  ['add-address-to-group', 'destination-address'],
  ['add-address-to-group'],
  ['inbound-interface'],
  ['outbound-interface'],
  ['icmp'],
  ['icmpv6'],
  ['tcp', 'flags', 'not'],
  ['tcp', 'flags'],
  ['tcp'],
  ['limit'],
  ['recent'],
  ['time'],
  ['ttl'],
  ['hop-limit'],
  ['vlan'],
  ['fragment'],
  ['ipsec'],
  ['connection-status'],
  ['fib', 'match'],
  ['fib'],
  ['gre', 'flags'],
  ['gre'],
  ['set'],
  ['log-options'],
  ['synproxy', 'tcp'],
  ['synproxy'],
]

/** Deletes a node as a whole if `ops` would leave nothing in it. */
function withoutEmptyNodes(raw: unknown, ops: ConfigOp[]): ConfigOp[] {
  return NODES.reduce((ops, node) => {
    const inside = (op: ConfigOp) => startsWith(op.path, node)
    if (!ops.some(inside)) return ops
    const after = get(ops.reduce(applyOp, raw), node)
    if (!isRecord(after) || Object.keys(after).length > 0) return ops
    return [...ops.filter((op) => !inside(op)), { op: 'delete', path: node }]
  }, ops)
}

/**
 * What to queue to turn the rule `raw`, or nothing for a new one, into
 * `values`: only what differs. `path` is where the rule is, in whatever kind
 * of ruleset.
 */
export function ruleFormToOps(
  path: string[],
  family: RuleFamily,
  raw: unknown,
  values: RuleFormValues,
): ConfigOp[] {
  const before = readRule(family, raw)
  const after = { ...values, ...(values.log ? {} : LOG_OPTIONS) }
  for (const [action, options] of Object.entries(ACTION_OPTIONS)) {
    if (values.action === action) continue
    // VyOS ignores a flowtable with another action. That is no reason to delete it.
    const keepsTarget = action === 'offload' && values.action === before.action
    Object.assign(after, keepsTarget ? { offloadTarget: before.offloadTarget } : options)
  }

  const flagOps = (flagsPath: string[], old: string[], flags: string[]) =>
    multiValueDiffOps(flagsPath, old, flags).map(
      ({ op, value = '' }): ConfigOp => ({ op, path: [...flagsPath, value] }),
    )
  const ops = [
    ...fieldOps<RuleOptions>([], before, after, OPTION_PATHS[family]),
    ...fieldOps(['source'], before.source, after.source, matchPaths(family)),
    ...fieldOps(['destination'], before.destination, after.destination, matchPaths(family)),
    ...flagOps(TCP_FLAGS_PATH, before.tcpFlags, after.tcpFlags),
    ...flagOps(TCP_FLAGS_UNSET_PATH, before.tcpFlagsUnset, after.tcpFlagsUnset),
  ]
  return withoutEmptyNodes(raw, ops).map((op) => ({ ...op, path: [...path, ...op.path] }))
}

// --- what VyOS can't load -------------------------------------------

const VLAN_TYPES = ['802.1q', '802.1ad']

/**
 * Why VyOS can't load a bridge rule, if so. It compares the contents of a
 * packet for each condition, and only for one version of IP. In VyOS 2025.11, no
 * other change of the firewall works until the next start if that happens to
 * the first one.
 */
export function bridgeConflict(values: RuleFormValues): string | undefined {
  const sides = [values.source, values.destination]
  const isSet = (...fields: (string | string[])[]) => fields.some((field) => (Array.isArray(field) ? field : field.trim()).length > 0)
  const type = values.ethernetType.trim()
  const addresses = sides.map(({ address }) => address.trim()).filter(Boolean)
  const has4Group = sides.some(({ addressGroup, networkGroup }) => isSet(addressGroup, networkGroup))
  const has6Group = sides.some(({ ipv6AddressGroup, ipv6NetworkGroup }) => isSet(ipv6AddressGroup, ipv6NetworkGroup))
  // VyOS takes them for IPv4, except next to an IPv6 group.
  const header = isSet(values.dscp, values.dscpExclude, values.packetLength, values.packetLengthExclude)
  const versioned = header || isSet(values.setDscp)
  const ttl = isSet(values.ttlEqual, values.ttlAbove, values.ttlBelow)
  const hopLimit = isSet(values.hopLimitEqual, values.hopLimitAbove, values.hopLimitBelow)
  const icmp = isSet(values.icmpTypeName, values.icmpType, values.icmpCode)
  const icmpv6 = isSet(values.icmpv6TypeName, values.icmpv6Type, values.icmpv6Code)

  const matches4 = addresses.some((address) => !address.includes(':')) || has4Group || ttl
  const matches6 = addresses.some((address) => address.includes(':')) || has6Group || hopLimit
  const only6Groups = has6Group && !has4Group
  const needs4 = type === 'ipv4' || matches4 || isSet(values.setTtl) || (versioned && !only6Groups)
  const needs6 = type === 'ipv6' || matches6 || isSet(values.setHopLimit) || (versioned && only6Groups)
  if ((needs4 && needs6) || (icmp && icmpv6)) {
    return versioned && !only6Groups && needs6
      ? 'VyOS only knows the DSCP and length of IPv4 packets here, but the rule also asks for IPv6.'
      : 'A packet is either IPv4 or IPv6, but the rule asks for both. Use two rules.'
  }
  // An ICMP type and the type inside a VLAN only conflict with what VyOS writes after them.
  const isV4 = type === 'ipv4' || matches4 || (icmp && !matches6 && type !== 'ipv6')
  const isV6 = !isV4 && (type === 'ipv6' || matches6 || icmpv6)
  const inVlan = values.vlanEthernetType.trim()
  const changesV4 = isSet(values.setTtl) || (isSet(values.setDscp) && !only6Groups)
  if ((isV6 && header && !only6Groups) || ((inVlan === 'ipv6' || (isV6 && inVlan !== 'ipv4')) && changesV4)) {
    return 'VyOS only knows the DSCP, length and TTL of IPv4 packets here, but the rule also asks for IPv6.'
  }
  if ((inVlan === 'ipv4' || (isV4 && inVlan !== 'ipv6')) && isSet(values.setHopLimit)) {
    return 'Only IPv6 packets have a hop limit, but the rule also asks for IPv4.'
  }
  if (inVlan === 'ipv4' && only6Groups && isSet(values.setDscp)) {
    return 'A packet is either IPv4 or IPv6, but the rule asks for both. Use two rules.'
  }
  const changesIp = isSet(values.setTtl, values.setDscp, values.setHopLimit)
  if ((type === 'arp' && (needs4 || needs6 || icmp || icmpv6)) || (inVlan === 'arp' && changesIp)) {
    return 'ARP has no IP addresses or other IP options.'
  }

  const hasVlan = isSet(values.vlanId, values.vlanPriority, values.vlanEthernetType)
  const matchesIp = matches4 || matches6 || header || icmp || icmpv6
  if (hasVlan && !VLAN_TYPES.includes(type) && (matchesIp || ['ipv4', 'ipv6', 'arp'].includes(type))) {
    return 'Choose 802.1q: VyOS needs it to combine a VLAN with other conditions.'
  }
}

// --- weekdays ---------------------------------------------------------

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** The names of the days in a value like "Monday,Tuesday". VyOS also accepts
 * "mon,2" and, for all other days, "!mon,2". */
export function weekdaysOf(value: string): string[] {
  const days = value
    .replace(/^!/, '')
    .split(',')
    .map((day) => day.trim())
    .filter(Boolean)
    .map((day) => {
      // 0 is Sunday.
      if (/^[0-6]$/.test(day)) return WEEKDAYS[(Number(day) + 6) % 7]
      return WEEKDAYS.find((name) => [name, name.slice(0, 3)].some((n) => n.toLowerCase() === day.toLowerCase())) ?? day
    })
  return value.startsWith('!') ? WEEKDAYS.filter((day) => !days.includes(day)) : days
}

// --- drag-and-drop rule reordering -----------------------------------

const MAX_RULE_NUMBER = 999999

/** VyOS orders rule evaluation strictly by ascending numeric value of
 * the `rule <N>` tag - there is no "move" primitive in its REST API,
 * so reordering is always a delete-and-recreate of every rule whose
 * number needs to change. To keep that blast radius as small as
 * possible (both for the pending-changes review and for what a human
 * expects "drag rule A above rule B" to actually touch), this first
 * tries to find a free integer strictly between the moved rule's new
 * neighbors and only renumbers that one rule; only when no such gap
 * exists (e.g. neighbors are consecutive integers like 10 and 11) does
 * it fall back to renumbering every rule in the ruleset to a clean,
 * evenly-spaced sequence matching the new order. */
function idealNumberBetween(prev: number | undefined, next: number | undefined): number | undefined {
  if (prev === undefined && next === undefined) return undefined
  if (prev === undefined) {
    // Moving to the very front: needs an integer in [1, next).
    if (next === undefined || next <= 1) return undefined
    return Math.floor(next / 2)
  }
  if (next === undefined) {
    // Moving to the very back.
    return prev + 10 <= MAX_RULE_NUMBER ? prev + 10 : idealNumberBetween(prev, MAX_RULE_NUMBER + 1)
  }
  if (next - prev <= 1) return undefined
  return prev + Math.floor((next - prev) / 2)
}

/** Removes the element at fromIndex and reinserts it at toIndex
 * (evaluated against the array with that element already removed -
 * the conventional "array move" semantics), without mutating arr. */
function moveItem<T>(arr: readonly T[], fromIndex: number, toIndex: number): T[] {
  const copy = arr.slice()
  const [item] = copy.splice(fromIndex, 1)
  copy.splice(toIndex, 0, item)
  return copy
}

/** Computes the ConfigOps to move the rule at `fromIndex` (in
 * `rules`, expected to already be in ascending-number display order)
 * to `toIndex`. Returns [] for a no-op move (same index, or an
 * out-of-bounds index). Deletes for every renumbered rule are always
 * emitted before any of the corresponding sets, regardless of how
 * many rules are affected - a full-renumber fallback could otherwise
 * have rule A's new number collide with rule B's not-yet-deleted old
 * content if sets and deletes were interleaved per-rule instead. */
export function reorderRuleOps(
  ref: RulesetRef,
  rules: readonly FirewallRule[],
  fromIndex: number,
  toIndex: number,
): ConfigOp[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    fromIndex >= rules.length ||
    toIndex < 0 ||
    toIndex >= rules.length
  ) {
    return []
  }

  const reordered = moveItem(rules, fromIndex, toIndex)
  const prevNumber = reordered[toIndex - 1] ? Number(reordered[toIndex - 1].number) : undefined
  const nextNumber = reordered[toIndex + 1] ? Number(reordered[toIndex + 1].number) : undefined
  const idealNumber = idealNumberBetween(prevNumber, nextNumber)

  const changes: { rule: FirewallRule; newNumber: string }[] =
    idealNumber !== undefined
      ? [{ rule: reordered[toIndex], newNumber: String(idealNumber) }]
      : reordered
          .map((rule, i) => ({ rule, newNumber: String((i + 1) * 10) }))
          .filter(({ rule, newNumber }) => rule.number !== newNumber)

  const ops: ConfigOp[] = []
  for (const { rule } of changes) {
    ops.push({ op: 'delete', path: rulePath(ref, rule.number) })
  }
  for (const { rule, newNumber } of changes) {
    ops.push(...subtreeToSetOps(rulePath(ref, newNumber), rule.raw))
  }
  return ops
}

/** Whether a move is queued. VyOS has none, so it is the only thing a user
 * does that deletes a rule and sets another one at once. */
export function isMoveQueued(ref: RulesetRef, changes: PendingChange[]): boolean {
  const rules = rulesetPath(ref, 'rule')
  const numberOf = ({ op }: PendingChange) => op.path[rules.length] ?? op.value
  const ofRules = changes.filter((change) => startsWith(change.op.path, rules))
  return ofRules.some(
    (deletion) =>
      deletion.op.op === 'delete' &&
      deletion.op.path.length === rules.length + 1 &&
      ofRules.some(
        (change) =>
          change.op.op === 'set' && groupOf(change) === groupOf(deletion) && numberOf(change) !== numberOf(deletion),
      ),
  )
}

/** Replays a VyOS JSON subtree as one `set` op per leaf: a string is a
 * leaf value, an array is a multi-value leaf, and `{}` is a flag node
 * (set with no value). Tag nodes are just nested objects. */
export function subtreeToSetOps(path: string[], raw: unknown): ConfigOp[] {
  if (Array.isArray(raw)) return raw.map((v): ConfigOp => ({ op: 'set', path, value: String(v), additive: true }))
  if (typeof raw !== 'object' || raw === null) return [{ op: 'set', path, value: String(raw) }]
  const entries = Object.entries(raw)
  if (entries.length === 0) return [{ op: 'set', path }]
  return entries.flatMap(([key, value]) => subtreeToSetOps([...path, key], value))
}

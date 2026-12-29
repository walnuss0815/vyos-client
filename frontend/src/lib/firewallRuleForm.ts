import { fieldOps, multiValueDiffOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, isRecord } from './configTree'
import { BLANK_MATCH, hasOtherOptions, MATCH_PATHS, rulePath, rulesetPath, type RulesetRef } from './firewallParse'
import type { FirewallFamily, FirewallRule, MatchFormValues } from './firewallTypes'
import { applyOp, get, groupOf, startsWith } from './queuedRows'
import type { ConfigOp } from './vyosApi'
import type { PendingChange } from '../store/pendingChanges'

// --- what a rule can have ---------------------------------------------

/** The options of a rule besides its source and destination. */
interface RuleOptions {
  action: string
  jumpTarget: string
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

  icmpTypeName: string
  icmpType: string
  icmpCode: string
  tcpMss: string

  ttlEqual: string
  ttlAbove: string
  ttlBelow: string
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
  tcpMss: '',
  ttlEqual: '',
  ttlAbove: '',
  ttlBelow: '',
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

function optionPaths(family: FirewallFamily): FieldPaths<RuleOptions> {
  const icmp = family === 'ipv6' ? 'icmpv6' : 'icmp'
  const ttl = family === 'ipv6' ? 'hop-limit' : 'ttl'
  return {
    action: ['action'],
    jumpTarget: ['jump-target'],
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

type OptionPaths = FieldPaths<RuleOptions>
const OPTION_PATHS = { ipv4: optionPaths('ipv4'), ipv6: optionPaths('ipv6') }

function byNode(paths: OptionPaths) {
  const nodes = new Map<string, [string, string[]][]>()
  for (const [option, path] of Object.entries(paths)) nodes.set(path[0], [...(nodes.get(path[0]) ?? []), [option, path]])
  return nodes
}
const PATHS_BY_NODE = { ipv4: byNode(OPTION_PATHS.ipv4), ipv6: byNode(OPTION_PATHS.ipv6) }

/** The paths of the options that a rule can have in the nodes that it has.
 * Looking at all of them is slow with thousands of rules. */
const usedPaths = (family: FirewallFamily, raw: unknown) =>
  Object.keys(isRecord(raw) ? raw : {}).flatMap((node) => PATHS_BY_NODE[family].get(node) ?? [])

const TCP_FLAGS_PATH = ['tcp', 'flags']
const TCP_FLAGS_UNSET_PATH = ['tcp', 'flags', 'not']

/** What only one action can have. VyOS rejects it with any other. */
const ACTION_OPTIONS: Record<string, Partial<RuleOptions>> = {
  jump: { jumpTarget: '' },
  queue: { queue: '', queueOptions: [] },
  synproxy: { synproxyMss: '', synproxyWindowScale: '' },
}
const LOG_OPTIONS: Partial<RuleOptions> = { logLevel: '', logGroup: '', logSnapshotLength: '', logQueueThreshold: '' }

type RuleOption = keyof RuleOptions | keyof MatchFormValues

/** What the rules of a ruleset or policy can do. */
export interface RuleAbilities {
  isPolicy: boolean
  actions: string[]
  /** Whether VyOS has the option here. */
  has: (option: RuleOption) => boolean
}

const FIREWALL_ACTIONS = ['accept', 'drop', 'reject', 'continue', 'jump', 'queue', 'return']
const PACKET_CHANGES: RuleOption[] = ['setMark', 'setConnectionMark', 'setDscp', 'setTcpMss', 'setTtl']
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
      actions: ['accept', 'drop', 'reject', 'return'],
      // For ICMPv6, `type` takes the name or the number.
      has: without(family === 'ipv6' ? [...NOT_IN_POLICY, 'icmpTypeName', 'icmpCode'] : NOT_IN_POLICY),
    }
  }
  const isInput = kind === 'base' && id === 'input'
  const isOutput = kind === 'base' && id === 'output'
  return {
    isPolicy: false,
    actions: isOutput ? FIREWALL_ACTIONS : [...FIREWALL_ACTIONS, 'synproxy'],
    has: without([
      ...ONLY_POLICY,
      ...(isInput ? (['outboundInterface', 'ipsecOut', ...PACKET_CHANGES] satisfies RuleOption[]) : []),
      ...(isOutput ? (['inboundInterface', 'ipsecIn'] satisfies RuleOption[]) : []),
    ]),
  }
}

// --- reading and writing ----------------------------------------------

export function readRule(family: FirewallFamily, raw: unknown): RuleFormValues {
  const flagsAt = (path: string[]) => {
    const flags = get(raw, path)
    return isRecord(flags) ? Object.keys(flags).filter((flag) => flag !== 'not') : []
  }
  return {
    ...readFields(raw, BLANK_OPTIONS, Object.fromEntries(usedPaths(family, raw)) as OptionPaths),
    source: readFields(child(raw, 'source'), BLANK_MATCH, MATCH_PATHS),
    destination: readFields(child(raw, 'destination'), BLANK_MATCH, MATCH_PATHS),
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
    // These change what happens to a packet, not which packets match.
    ['offload-target'],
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
  family: FirewallFamily,
  raw: unknown,
  values: RuleFormValues,
): ConfigOp[] {
  const before = readRule(family, raw)
  const after = { ...values, ...(values.log ? {} : LOG_OPTIONS) }
  for (const [action, options] of Object.entries(ACTION_OPTIONS)) {
    if (values.action !== action) Object.assign(after, options)
  }

  const flagOps = (flagsPath: string[], old: string[], flags: string[]) =>
    multiValueDiffOps(flagsPath, old, flags).map(
      ({ op, value = '' }): ConfigOp => ({ op, path: [...flagsPath, value] }),
    )
  const ops = [
    ...fieldOps<RuleOptions>([], before, after, OPTION_PATHS[family]),
    ...fieldOps(['source'], before.source, after.source, MATCH_PATHS),
    ...fieldOps(['destination'], before.destination, after.destination, MATCH_PATHS),
    ...flagOps(TCP_FLAGS_PATH, before.tcpFlags, after.tcpFlags),
    ...flagOps(TCP_FLAGS_UNSET_PATH, before.tcpFlagsUnset, after.tcpFlagsUnset),
  ]
  return withoutEmptyNodes(raw, ops).map((op) => ({ ...op, path: [...path, ...op.path] }))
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

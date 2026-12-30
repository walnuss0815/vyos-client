import { entryOps, fieldOps, flagOps, readEntries, readFlags, readFields, type FieldPaths } from './configOps'
import { child, childEntries, entriesOf, isRecord } from './configTree'
import { parseQosMatches, qosMatchOps, type QosMatch } from './qosMatchForm'
import type { ConfigOp } from './vyosApi'
import { isSince } from './vyosVersion'

// --- options ---------------------------------------------------------------------

/** All options that a policy, a class or a default class can have. Each type
 * of policy only knows some of them, see QOS_POLICY_TYPES. */
export interface QosOptions {
  description: string
  bandwidth: string
  ceiling: string
  burst: string
  latency: string
  mtu: string
  exceed: string
  notExceed: string
  priority: string
  quantum: string
  queueType: string
  queueLimit: string
  codelQuantum: string
  flows: string
  interval: string
  target: string
  averagePacket: string
  minThreshold: string
  maxThreshold: string
  markProbability: string
  setDscp: string
  flowIsolation: string
  natLookup: boolean
  keepGso: boolean
  ackFilter: boolean
  ackFilterAggressive: boolean
  rtt: string
  hashInterval: string
  delay: string
  loss: string
  duplicate: string
  corruption: string
  reordering: string
  linkshareM1: string
  linkshareD: string
  linkshareM2: string
  realtimeM1: string
  realtimeD: string
  realtimeM2: string
  upperlimitM1: string
  upperlimitD: string
  upperlimitM2: string
}

export type QosOption = keyof QosOptions

export const BLANK_QOS_OPTIONS: QosOptions = {
  description: '',
  bandwidth: '',
  ceiling: '',
  burst: '',
  latency: '',
  mtu: '',
  exceed: '',
  notExceed: '',
  priority: '',
  quantum: '',
  queueType: '',
  queueLimit: '',
  codelQuantum: '',
  flows: '',
  interval: '',
  target: '',
  averagePacket: '',
  minThreshold: '',
  maxThreshold: '',
  markProbability: '',
  setDscp: '',
  flowIsolation: '',
  natLookup: false,
  keepGso: false,
  ackFilter: false,
  ackFilterAggressive: false,
  rtt: '',
  hashInterval: '',
  delay: '',
  loss: '',
  duplicate: '',
  corruption: '',
  reordering: '',
  linkshareM1: '',
  linkshareD: '',
  linkshareM2: '',
  realtimeM1: '',
  realtimeD: '',
  realtimeM2: '',
  upperlimitM1: '',
  upperlimitD: '',
  upperlimitM2: '',
}

const PATHS: FieldPaths<QosOptions> = {
  description: ['description'],
  bandwidth: ['bandwidth'],
  ceiling: ['ceiling'],
  burst: ['burst'],
  latency: ['latency'],
  mtu: ['mtu'],
  exceed: ['exceed'],
  notExceed: ['not-exceed'],
  priority: ['priority'],
  quantum: ['quantum'],
  queueType: ['queue-type'],
  queueLimit: ['queue-limit'],
  codelQuantum: ['codel-quantum'],
  flows: ['flows'],
  interval: ['interval'],
  target: ['target'],
  averagePacket: ['average-packet'],
  minThreshold: ['minimum-threshold'],
  maxThreshold: ['maximum-threshold'],
  markProbability: ['mark-probability'],
  setDscp: ['set-dscp'],
  flowIsolation: ['flow-isolation'],
  natLookup: ['flow-isolation-nat'],
  keepGso: ['no-split-gso'],
  ackFilter: ['ack-filter'],
  ackFilterAggressive: ['ack-filter', 'aggressive'],
  rtt: ['rtt'],
  hashInterval: ['hash-interval'],
  delay: ['delay'],
  loss: ['loss'],
  duplicate: ['duplicate'],
  corruption: ['corruption'],
  reordering: ['reordering'],
  linkshareM1: ['linkshare', 'm1'],
  linkshareD: ['linkshare', 'd'],
  linkshareM2: ['linkshare', 'm2'],
  realtimeM1: ['realtime', 'm1'],
  realtimeD: ['realtime', 'd'],
  realtimeM2: ['realtime', 'm2'],
  upperlimitM1: ['upperlimit', 'm1'],
  upperlimitD: ['upperlimit', 'd'],
  upperlimitM2: ['upperlimit', 'm2'],
}

/** The part of PATHS that a type of policy knows. */
const pathsOf = (options: QosOption[]) =>
  Object.fromEntries(options.map((option) => [option, PATHS[option]])) as FieldPaths<QosOptions>

// --- types of policies -------------------------------------------------------------

const CODEL: QosOption[] = ['codelQuantum', 'flows', 'interval', 'target']
const QUEUE: QosOption[] = ['queueType', 'queueLimit', ...CODEL]
const RED: QosOption[] = ['averagePacket', 'minThreshold', 'maxThreshold', 'markProbability']
const LIMIT: QosOption[] = ['bandwidth', 'burst', 'mtu', 'exceed', 'notExceed']
const SHAPED: QosOption[] = ['bandwidth', 'ceiling', 'burst', 'priority', 'setDscp', ...QUEUE, ...RED]
const CURVES: QosOption[] = [
  ...(['linkshareM1', 'linkshareD', 'linkshareM2'] as const),
  ...(['realtimeM1', 'realtimeD', 'realtimeM2'] as const),
  ...(['upperlimitM1', 'upperlimitD', 'upperlimitM2'] as const),
]

interface PolicyType {
  label: string
  help: string
  /** Of the policy itself. */
  options: QosOption[]
  /** Whether it has settings for each IP precedence. */
  hasPrecedences?: boolean
  /** Only for types with classes. */
  classes?: {
    /** The lowest and the highest number of a class. */
    from: number
    to: number
    options: QosOption[]
    /** Of the traffic that is in no class. */
    defaultOptions: QosOption[]
  }
}

/** The types with a form. Policies of others can still be assigned. */
export const QOS_POLICY_TYPES: Record<string, PolicyType> = {
  shaper: {
    label: 'Shaper',
    help: 'Shares the bandwidth between classes of traffic. The usual choice for an uplink.',
    options: ['description', 'bandwidth'],
    classes: { from: 2, to: 4095, options: ['description', ...SHAPED], defaultOptions: SHAPED },
  },
  'shaper-hfsc': {
    label: 'Shaper (HFSC)',
    help: 'Like Shaper, but can also guarantee a short delay, for example for voice.',
    options: ['description', 'bandwidth'],
    classes: { from: 1, to: 4095, options: ['description', ...CURVES], defaultOptions: CURVES },
  },
  limiter: {
    label: 'Limiter',
    help: 'Drops traffic above a rate. The only type for incoming traffic.',
    options: ['description'],
    classes: { from: 1, to: 4090, options: ['description', ...LIMIT, 'priority'], defaultOptions: LIMIT },
  },
  'priority-queue': {
    label: 'Priority queue',
    help: 'Always sends the traffic of the lowest class first.',
    options: ['description'],
    classes: { from: 1, to: 7, options: ['description', ...QUEUE], defaultOptions: QUEUE },
  },
  'round-robin': {
    label: 'Round robin',
    help: 'Lets the classes send in turns.',
    options: ['description'],
    classes: { from: 1, to: 4095, options: ['description', 'quantum', ...QUEUE], defaultOptions: QUEUE },
  },
  cake: {
    label: 'CAKE',
    help: 'Keeps delays short and shares the bandwidth fairly, without classes.',
    options: [
      ...(['description', 'bandwidth', 'rtt', 'flowIsolation'] as const),
      ...(['natLookup', 'keepGso', 'ackFilter', 'ackFilterAggressive'] as const),
    ],
  },
  'fq-codel': {
    label: 'FQ-CoDel',
    help: 'Keeps delays short, without a limit for the bandwidth.',
    options: ['description', 'queueLimit', ...CODEL],
  },
  'rate-control': {
    label: 'Rate control',
    help: 'One limit for all traffic.',
    options: ['description', 'bandwidth', 'burst', 'latency'],
  },
  'fair-queue': {
    label: 'Fair queue (SFQ)',
    help: 'Lets all connections send in turns. FQ-CoDel does the same and also keeps delays short.',
    options: ['description', 'queueLimit', 'hashInterval'],
  },
  'random-detect': {
    label: 'Random detect (WRED)',
    help: 'Drops some packets before the queue is full, less important ones first. For routers with very many connections.',
    options: ['description', 'bandwidth'],
    hasPrecedences: true,
  },
  'drop-tail': {
    label: 'Drop tail',
    help: 'One simple queue: first in, first out.',
    options: ['description', 'queueLimit'],
  },
  'network-emulator': {
    label: 'Network emulator',
    help: 'Makes a connection worse on purpose, to test how programs behave on a bad line.',
    options: [
      ...(['description', 'bandwidth', 'delay', 'loss'] as const),
      ...(['duplicate', 'corruption', 'reordering', 'queueLimit'] as const),
    ],
  },
}

// --- policies ------------------------------------------------------------------------

export const qosPolicyPath = (type: string, name: string) => ['qos', 'policy', type, name]
export const qosClassPath = (policy: { type: string; name: string }, number: string) => [
  ...qosPolicyPath(policy.type, policy.name),
  'class',
  number,
]

export interface QosClass extends QosOptions {
  number: string
  matchGroups: string[]
  matches: QosMatch[]
}

/** When a policy of the type random-detect drops packets of one IP precedence,
 * the first digit of the DSCP. */
export interface QosPrecedence
  extends Pick<QosOptions, 'averagePacket' | 'minThreshold' | 'maxThreshold' | 'markProbability' | 'queueLimit'> {
  number: string
}

const BLANK_PRECEDENCE = { averagePacket: '', minThreshold: '', maxThreshold: '', markProbability: '', queueLimit: '' }
const PRECEDENCES = {
  id: 'number' as const,
  blank: BLANK_PRECEDENCE,
  fields: {
    averagePacket: PATHS.averagePacket,
    minThreshold: PATHS.minThreshold,
    maxThreshold: PATHS.maxThreshold,
    markProbability: PATHS.markProbability,
    queueLimit: PATHS.queueLimit,
  },
}
const IP_PRECEDENCES = ['0', '1', '2', '3', '4', '5', '6', '7']

/** An entry for the next precedence without one. */
export const nextQosPrecedence = (entries: QosPrecedence[]): QosPrecedence => ({
  number: IP_PRECEDENCES.find((number) => entries.every((entry) => entry.number !== number)) ?? '',
  ...BLANK_PRECEDENCE,
})

export interface QosPolicyValues extends QosOptions {
  type: string
  name: string
  precedences: QosPrecedence[]
  /** For traffic that is in no class. */
  default: QosOptions
}

export interface QosPolicy extends QosPolicyValues {
  classes: QosClass[]
}

export const BLANK_QOS_CLASS: QosClass = { ...BLANK_QOS_OPTIONS, number: '', matchGroups: [], matches: [] }
export const BLANK_QOS_POLICY: QosPolicy = {
  ...BLANK_QOS_OPTIONS,
  type: 'shaper',
  name: '',
  precedences: [],
  default: BLANK_QOS_OPTIONS,
  classes: [],
}

function readOptions(node: unknown): QosOptions {
  const options = readFields(node, BLANK_QOS_OPTIONS, PATHS)
  const isolation = child(node, 'flow-isolation')
  if (!isRecord(isolation)) return options
  const flags = readFlags(isolation)
  return {
    ...options,
    flowIsolation: flags.filter((flag) => flag !== 'nat').join(', '),
    natLookup: flags.includes('nat'),
  }
}

/** Whether `flow-isolation` of CAKE is a node with an option for each choice and
 * for NAT, as before 2026.11, and not a value. */
export function usesIsolationNode(has: (path: string[]) => boolean, version = ''): boolean {
  const cake = qosPolicyPath('cake', '*')
  if (!has([...cake, 'flow-isolation', 'nat'])) return false
  // Without the options of the router, it seems to have both.
  return !has([...cake, 'flow-isolation-nat']) || (version !== '' && !isSince(version, 2026, 11))
}

/** The options below `flow-isolation` where it is a node. */
const isolationFlags = ({ flowIsolation, natLookup }: QosOptions) => [
  ...flowIsolation.split(', ').filter(Boolean),
  ...(natLookup ? ['nat'] : []),
]

/** The policies of all types, also of those without a form. */
export const parseQosPolicies = (qos: unknown): QosPolicy[] =>
  childEntries(qos, 'policy').flatMap(([type, policies]) =>
    entriesOf(policies).map(([name, node]) => ({
      ...readOptions(node),
      type,
      name,
      precedences: readEntries<QosPrecedence, 'number'>(child(node, 'precedence'), PRECEDENCES),
      default: readOptions(child(node, 'default')),
      classes: childEntries(node, 'class').map(([number, cls]) => ({
        ...readOptions(cls),
        number,
        matchGroups: readFields(cls, { groups: [] as string[] }, { groups: ['match-group'] }).groups,
        matches: parseQosMatches(cls),
      })),
    })),
  )

/** The classes are queued on their own, see qosClassToOps. For `isolationNode`,
 * see usesIsolationNode. */
export function qosPolicyToOps(
  before: QosPolicyValues | undefined,
  after: QosPolicyValues,
  isolationNode = false,
): ConfigOp[] {
  const path = qosPolicyPath(after.type, after.name.trim())
  const old = before ?? BLANK_QOS_POLICY
  const { options, classes, hasPrecedences } = QOS_POLICY_TYPES[after.type]
  const values = after.ackFilter ? after : { ...after, ackFilterAggressive: false }
  const isOwn = (option: QosOption) => !isolationNode || !['flowIsolation', 'natLookup'].includes(option)
  const ops = [
    ...fieldOps<QosOptions>(path, old, values, pathsOf(options.filter(isOwn)), [['ack-filter']]),
    ...(isolationNode && options.includes('flowIsolation')
      ? flagOps([...path, 'flow-isolation'], isolationFlags(old), isolationFlags(after))
      : []),
    ...fieldOps([...path, 'default'], old.default, after.default, pathsOf(classes?.defaultOptions ?? [])),
    ...entryOps<QosPrecedence, 'number'>({
      path: [...path, 'precedence'],
      before: old.precedences,
      after: hasPrecedences ? after.precedences : [],
      ...PRECEDENCES,
    }),
  ]
  return before || ops.length > 0 ? ops : [{ op: 'set', path }]
}

export function qosClassToOps(
  policy: { type: string; name: string },
  before: QosClass | undefined,
  after: QosClass,
): ConfigOp[] {
  const path = qosClassPath(policy, after.number.trim())
  return [
    ...entryOps<Omit<QosClass, 'matches'>, 'number'>({
      path: path.slice(0, -1),
      id: 'number',
      before: before ? [before] : [],
      after: [after],
      blank: BLANK_QOS_CLASS,
      fields: { ...pathsOf(QOS_POLICY_TYPES[policy.type].classes?.options ?? []), matchGroups: ['match-group'] },
    }),
    ...qosMatchOps(path, before?.matches ?? [], after.matches),
  ]
}

// --- checks --------------------------------------------------------------------------

/** VyOS also accepts other units in some places, but then fails to apply them. */
export function rateError(input: string): string | undefined {
  const rate = input.trim()
  if (rate && !/^(0*[1-9]\d*([kmgt]?bit)?|0*(100|[1-9]\d?)%)$/.test(rate)) return 'Enter a rate like 10mbit or 50%.'
}

/** Compares the thresholds like VyOS, which has a default only for the upper one. */
export function thresholdError({ minThreshold, maxThreshold, queueLimit }: QosPrecedence): string | undefined {
  const max = Number(maxThreshold.trim() || 18)
  if (minThreshold.trim() && Number(minThreshold) >= max) {
    return `Has to be more than ${minThreshold.trim()}, where dropping starts.`
  }
  if (queueLimit.trim() && Number(queueLimit) < max) return "Can't be more than the length of the queue."
}

/** The HFSC options that are missing in a class, if any. */
export function curveError(options: QosOptions): string | undefined {
  const { linkshareM2, realtimeM2, upperlimitM2 } = options
  if (!linkshareM2 && !realtimeM2 && !upperlimitM2) return 'a rate'
  if (upperlimitM2 && !linkshareM2) return 'a rate for its share, because it has an upper limit'
}

/** What a policy still needs before an interface can use it. */
export function qosPolicyGaps({ type, bandwidth, classes, ...policy }: QosPolicy): string[] {
  if (type === 'rate-control') return bandwidth ? [] : ['a bandwidth']
  const missing = (options: QosOptions) => {
    if (type === 'shaper-hfsc') return curveError(options)
    if (!options.bandwidth) return 'a bandwidth'
  }
  if (!['shaper', 'shaper-hfsc', 'limiter'].includes(type)) return []
  const gaps = [{ owner: 'the default class', gap: missing(policy.default) }]
  // The classes of a shaper have a default.
  if (type !== 'shaper') gaps.push(...classes.map((cls) => ({ owner: `class ${cls.number}`, gap: missing(cls) })))
  return gaps.filter(({ gap }) => gap).map(({ owner, gap }) => `${gap} for ${owner}`)
}

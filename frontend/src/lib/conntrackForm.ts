import { fieldOps, flagOps, multiValueDiffOps, readFields, readFlags, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { parseRules } from './firewallParse'
import { readRule, ruleFormToOps, type RuleFormValues } from './firewallRuleForm'
import { FIREWALL_FAMILIES, type FirewallFamily, type FirewallRule } from './firewallTypes'
import { get } from './queuedRows'
import type { ConfigOp } from './vyosApi'

export const conntrackPath = (...rest: string[]) => ['system', 'conntrack', ...rest]

// --- settings ----------------------------------------------------------------

export const CONNTRACK_MODULES: Record<string, string> = {
  ftp: 'FTP',
  tftp: 'TFTP',
  pptp: 'PPTP',
  sip: 'SIP',
  h323: 'H.323',
  rtsp: 'RTSP',
  nfs: 'NFS',
  sqlnet: 'SQL*Net',
}
export const LOG_PROTOCOLS: Record<string, string> = { tcp: 'TCP', udp: 'UDP', icmp: 'ICMP', other: 'Others' }

interface PlainSettings {
  tableSize: string
  flowAccounting: boolean
  hashSize: string
  expectTableSize: string
  halfOpen: string
  loose: string
  maxRetrans: string
  logTimestamp: boolean
  logLevel: string
  logQueueSize: string
}

export interface ConntrackSettings extends PlainSettings {
  modules: string[]
  /** The protocols whose events are logged. */
  logNew: string[]
  logUpdate: string[]
  logDestroy: string[]
}

const BLANK_SETTINGS: PlainSettings = {
  tableSize: '',
  flowAccounting: false,
  hashSize: '',
  expectTableSize: '',
  halfOpen: '',
  loose: '',
  maxRetrans: '',
  logTimestamp: false,
  logLevel: '',
  logQueueSize: '',
}

const SETTINGS_PATHS: FieldPaths<PlainSettings> = {
  tableSize: ['table-size'],
  flowAccounting: ['flow-accounting'],
  hashSize: ['hash-size'],
  expectTableSize: ['expect-table-size'],
  halfOpen: ['tcp', 'half-open-connections'],
  loose: ['tcp', 'loose'],
  maxRetrans: ['tcp', 'max-retrans'],
  logTimestamp: ['log', 'timestamp'],
  logLevel: ['log', 'log-level'],
  logQueueSize: ['log', 'queue-size'],
}

const EVENTS = [
  { key: 'logNew', node: 'new' },
  { key: 'logUpdate', node: 'update' },
  { key: 'logDestroy', node: 'destroy' },
] as const

/** For VyOS, an event without protocols means all of them. */
function readEvent(node: unknown): string[] {
  const protocols = readFlags(node)
  return node !== undefined && protocols.length === 0 ? Object.keys(LOG_PROTOCOLS) : protocols
}

export function parseConntrackSettings(system: unknown): ConntrackSettings {
  const conntrack = child(system, 'conntrack')
  const event = (name: string) => readEvent(get(conntrack, ['log', 'event', name]))
  return {
    ...readFields(conntrack, BLANK_SETTINGS, SETTINGS_PATHS),
    modules: readFlags(child(conntrack, 'modules')),
    logNew: event('new'),
    logUpdate: event('update'),
    logDestroy: event('destroy'),
  }
}

export const logsEvents = (values: ConntrackSettings) => EVENTS.some(({ key }) => values[key].length > 0)

export function conntrackSettingsToOps(before: ConntrackSettings, after: ConntrackSettings): ConfigOp[] {
  // Without an event, the logger of VyOS doesn't start, whatever else is set.
  const stopsLogging = logsEvents(before) && !logsEvents(after)
  const { logTimestamp, logLevel, logQueueSize } = before
  return [
    ...fieldOps<PlainSettings>(
      conntrackPath(),
      before,
      stopsLogging ? { ...after, logTimestamp, logLevel, logQueueSize } : after,
      SETTINGS_PATHS,
      [['tcp']],
    ),
    ...flagOps(conntrackPath('modules'), before.modules, after.modules),
    ...(stopsLogging
      ? [{ op: 'delete', path: conntrackPath('log') } satisfies ConfigOp]
      : EVENTS.flatMap(({ key, node }) => eventOps(conntrackPath('log', 'event', node), before[key], after[key]))),
  ]
}

/** Sets all protocols again, because the node can have none for all of them. */
function eventOps(path: string[], before: string[], after: string[]): ConfigOp[] {
  if (multiValueDiffOps(path, before, after).length === 0) return []
  return [
    ...(before.length > 0 ? [{ op: 'delete', path } satisfies ConfigOp] : []),
    ...after.map((protocol): ConfigOp => ({ op: 'set', path: [...path, protocol] })),
  ]
}

// --- rules for traffic that isn't tracked ------------------------------------------

export const ignoreRulePath = ({ family, number }: { family: FirewallFamily; number: string }) =>
  conntrackPath('ignore', family, 'rule', number)

/** They are like firewall rules, but have fewer options. */
export type IgnoreRule = FirewallRule & { family: FirewallFamily }

export const parseIgnoreRules = (system: unknown): IgnoreRule[] =>
  FIREWALL_FAMILIES.flatMap((family) =>
    parseRules(family, get(system, ['conntrack', 'ignore', family])).map((rule) => ({ ...rule, family })),
  )

export interface IgnoreRuleValues extends RuleFormValues {
  /** Unlike in the firewall, only one name. */
  interfaceName: string
}

const INTERFACE = { interfaceName: ['inbound-interface'] }

export const readIgnoreRule = ({ family, raw }: Pick<FirewallRule, 'family' | 'raw'>): IgnoreRuleValues => ({
  ...readRule(family, raw),
  ...readFields(raw, { interfaceName: '' }, INTERFACE),
})

/** `raw` is undefined for a new rule. */
export function ignoreRuleToOps(
  family: FirewallFamily,
  number: string,
  raw: unknown,
  values: IgnoreRuleValues,
): ConfigOp[] {
  const path = ignoreRulePath({ family, number })
  const ops = [
    ...ruleFormToOps(path, family, raw, values),
    ...fieldOps(path, readIgnoreRule({ family, raw }), values, INTERFACE as FieldPaths<IgnoreRuleValues>),
  ]
  return raw === undefined && ops.length === 0 ? [{ op: 'set', path }] : ops
}

/** Whether a rule switches off tracking for everything. VyOS doesn't look at
 * the MAC groups that its IPv6 rules can have. */
export function ignoresEverything(values: IgnoreRuleValues): boolean {
  const isAny = (value: string) => ['', 'any', 'all'].includes(value.trim())
  const { source, destination, interfaceName, protocol, tcpFlags, tcpFlagsUnset } = values
  const matches = [source, destination].flatMap((match) => [
    match.address,
    match.port,
    match.addressGroup,
    match.networkGroup,
    match.domainGroup,
    match.portGroup,
  ])
  return [interfaceName, protocol, ...matches].every(isAny) && tcpFlags.length + tcpFlagsUnset.length === 0
}

// --- timeouts of certain connections --------------------------------------------

interface TimeoutMatch {
  address: string
  port: string
}

export interface TimeoutRuleValues {
  description: string
  inboundInterface: string
  tcp: boolean
  tcpEstablished: string
  tcpSynSent: string
  tcpSynRecv: string
  tcpFinWait: string
  tcpCloseWait: string
  tcpLastAck: string
  tcpTimeWait: string
  tcpClose: string
  udp: boolean
  udpReplied: string
  udpUnreplied: string
}

export interface TimeoutRule extends TimeoutRuleValues {
  family: FirewallFamily
  number: string
  source: TimeoutMatch
  destination: TimeoutMatch
}

const BLANK_TIMEOUT_MATCH: TimeoutMatch = { address: '', port: '' }
const NO_TCP = {
  tcp: false,
  tcpEstablished: '',
  tcpSynSent: '',
  tcpSynRecv: '',
  tcpFinWait: '',
  tcpCloseWait: '',
  tcpLastAck: '',
  tcpTimeWait: '',
  tcpClose: '',
}
const NO_UDP = { udp: false, udpReplied: '', udpUnreplied: '' }

export const BLANK_TIMEOUT_RULE: TimeoutRule = {
  family: 'ipv4',
  number: '',
  description: '',
  inboundInterface: '',
  ...NO_TCP,
  ...NO_UDP,
  source: BLANK_TIMEOUT_MATCH,
  destination: BLANK_TIMEOUT_MATCH,
}

const TIMEOUT_MATCH_PATHS: FieldPaths<TimeoutMatch> = { address: ['address'], port: ['port'] }
const TCP = ['protocol', 'tcp']
const UDP = ['protocol', 'udp']
const TIMEOUT_PATHS: FieldPaths<TimeoutRuleValues> = {
  description: ['description'],
  inboundInterface: ['inbound-interface'],
  tcp: TCP,
  tcpEstablished: [...TCP, 'established'],
  tcpSynSent: [...TCP, 'syn-sent'],
  tcpSynRecv: [...TCP, 'syn-recv'],
  tcpFinWait: [...TCP, 'fin-wait'],
  tcpCloseWait: [...TCP, 'close-wait'],
  tcpLastAck: [...TCP, 'last-ack'],
  tcpTimeWait: [...TCP, 'time-wait'],
  tcpClose: [...TCP, 'close'],
  udp: UDP,
  udpReplied: [...UDP, 'replied'],
  udpUnreplied: [...UDP, 'unreplied'],
}

export const timeoutRulePath = ({ family, number }: { family: FirewallFamily; number: string }) =>
  conntrackPath('timeout', 'custom', family, 'rule', number)

export const parseTimeoutRules = (system: unknown): TimeoutRule[] =>
  FIREWALL_FAMILIES.flatMap((family) =>
    childEntries(get(system, ['conntrack', 'timeout', 'custom', family]), 'rule').map(([number, node]) => ({
      ...readFields<TimeoutRuleValues>(node, BLANK_TIMEOUT_RULE, TIMEOUT_PATHS),
      family,
      number,
      source: readFields(child(node, 'source'), BLANK_TIMEOUT_MATCH, TIMEOUT_MATCH_PATHS),
      destination: readFields(child(node, 'destination'), BLANK_TIMEOUT_MATCH, TIMEOUT_MATCH_PATHS),
    })),
  )

/** `before` is undefined for a new rule. */
export function timeoutRuleToOps(before: TimeoutRule | undefined, after: TimeoutRule): ConfigOp[] {
  const path = timeoutRulePath({ family: after.family, number: after.number.trim() })
  const old = before ?? BLANK_TIMEOUT_RULE
  const values = { ...after, ...(after.tcp ? {} : NO_TCP), ...(after.udp ? {} : NO_UDP) }
  return [
    // VyOS allows only one of the protocols, and even its empty node counts.
    ...fieldOps<TimeoutRuleValues>(path, old, values, TIMEOUT_PATHS, [TCP, UDP]),
    ...(['source', 'destination'] as const).flatMap((side) =>
      fieldOps([...path, side], old[side], after[side], TIMEOUT_MATCH_PATHS),
    ),
  ]
}

/** For the interfaces and protocols of both kinds of rules. */
export const noNegationError = (input: string) =>
  input.trim().startsWith('!') ? "VyOS doesn't accept ! here." : undefined

/** Whether the router has any settings or rules for it. */
export const usesConntrack = (system: unknown) =>
  JSON.stringify(parseConntrackSettings(system)) !== JSON.stringify(parseConntrackSettings(undefined)) ||
  parseIgnoreRules(system).length + parseTimeoutRules(system).length > 0

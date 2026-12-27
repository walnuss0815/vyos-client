import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries, isRecord } from './configTree'
import type { ConfigOp } from './vyosApi'

export const wanPath = (...rest: string[]) => ['load-balancing', 'wan', ...rest]
export const wanInterfacePath = (name: string) => wanPath('interface-health', name)
export const wanRulePath = (number: string) => wanPath('rule', number)

// --- settings ----------------------------------------------------------------

export interface WanSettings {
  disableSourceNat: boolean
  localTraffic: boolean
  flushConnections: boolean
  onlyDefaultRoute: boolean
  stickyInbound: boolean
  hook: string
}

const SETTINGS_PATHS: FieldPaths<WanSettings> = {
  disableSourceNat: ['disable-source-nat'],
  localTraffic: ['enable-local-traffic'],
  flushConnections: ['flush-connections'],
  onlyDefaultRoute: ['only-default-route'],
  stickyInbound: ['sticky-connections', 'inbound'],
  hook: ['hook'],
}

const BLANK_SETTINGS: WanSettings = {
  disableSourceNat: false,
  localTraffic: false,
  flushConnections: false,
  onlyDefaultRoute: false,
  stickyInbound: false,
  hook: '',
}

export const parseWanSettings = (loadBalancing: unknown): WanSettings =>
  readFields(child(loadBalancing, 'wan'), BLANK_SETTINGS, SETTINGS_PATHS)

export const wanSettingsToOps = (before: WanSettings, after: WanSettings): ConfigOp[] =>
  // For VyOS, an empty sticky-connections node still means on.
  fieldOps(wanPath(), before, after, SETTINGS_PATHS, [['sticky-connections']])

/** What keeps VyOS from accepting the configuration. */
export function wanProblems(loadBalancing: unknown): string[] {
  const wan = child(loadBalancing, 'wan')
  // The queue leaves the empty list of deleted entries, VyOS doesn't.
  const isSet = Object.entries(isRecord(wan) ? wan : {}).some(
    ([key, node]) => !['interface-health', 'rule'].includes(key) || Object.keys(node as object).length > 0,
  )
  const names = parseWanInterfaces(loadBalancing).map(({ name }) => name)
  const missing = parseWanRules(loadBalancing).flatMap(({ number, interfaces }) =>
    interfaces
      .filter(({ name }) => !names.includes(name))
      .map(({ name }) => `There is no WAN interface ${name}, but rule ${number} uses it.`),
  )
  return isSet && names.length === 0 ? ['WAN load balancing needs at least one interface.', ...missing] : missing
}

// --- interfaces ----------------------------------------------------------------

export interface WanCheck {
  number: string
  type: string
  target: string
  script: string
  responseTime: string
  ttlLimit: string
}

export interface WanInterface {
  name: string
  nexthop: string
  failureCount: string
  successCount: string
  checks: WanCheck[]
}

export const newWanCheck = (checks: WanCheck[]): WanCheck => ({
  ...BLANK_CHECK,
  number: String(Math.max(-1, ...checks.map((check) => Number(check.number))) + 1),
})

const BLANK_CHECK: Omit<WanCheck, 'number'> = { type: '', target: '', script: '', responseTime: '', ttlLimit: '' }

const CHECKS = {
  id: 'number' as const,
  blank: BLANK_CHECK,
  fields: {
    type: ['type'],
    target: ['target'],
    script: ['test-script'],
    responseTime: ['resp-time'],
    ttlLimit: ['ttl-limit'],
  },
}

export const BLANK_WAN_INTERFACE: WanInterface = {
  name: '',
  nexthop: '',
  failureCount: '',
  successCount: '',
  checks: [],
}

const INTERFACE_PATHS: FieldPaths<Omit<WanInterface, 'name' | 'checks'>> = {
  nexthop: ['nexthop'],
  failureCount: ['failure-count'],
  successCount: ['success-count'],
}

export const parseWanInterfaces = (loadBalancing: unknown): WanInterface[] =>
  childEntries(child(loadBalancing, 'wan'), 'interface-health').map(([name, node]) => ({
    ...readFields(node, BLANK_WAN_INTERFACE, INTERFACE_PATHS),
    name,
    checks: readEntries<WanCheck, 'number'>(child(node, 'test'), CHECKS),
  }))

export function wanInterfaceToOps(before: WanInterface | undefined, after: WanInterface): ConfigOp[] {
  const path = wanInterfacePath(after.name.trim())
  const old = before ?? BLANK_WAN_INTERFACE
  return [
    ...fieldOps(path, old, after, INTERFACE_PATHS),
    ...entryOps<WanCheck, 'number'>({
      ...CHECKS,
      path: [...path, 'test'],
      before: old.checks,
      after: after.checks,
    }),
  ]
}

/** Such as "0: ttl 192.0.2.1, 3 hops, 5 s", with VyOS's defaults for what
 * isn't set. */
export function describeWanCheck({ number, type, target, script, responseTime, ttlLimit }: WanCheck): string {
  if (type === 'user-defined') return `${number}: ${script || 'no script'}`
  const parts = [`${type || 'ping'} ${target || 'nothing'}`]
  if (type === 'ttl') parts.push(`${ttlLimit || '1'} hops`)
  return `${number}: ${[...parts, `${responseTime || '5'} s`].join(', ')}`
}

// --- rules -----------------------------------------------------------------------

export interface WanMatch {
  address: string
  port: string
  addressGroup: string
  networkGroup: string
  domainGroup: string
  portGroup: string
}

interface WanRuleInterface {
  name: string
  weight: string
}

export interface WanRule {
  number: string
  description: string
  inboundInterface: string
  protocol: string
  exclude: boolean
  failover: boolean
  perPacket: boolean
  /** Its node alone already limits, with VyOS's defaults. */
  limited: boolean
  limitRate: string
  limitPeriod: string
  limitBurst: string
  limitThreshold: string
  source: WanMatch
  destination: WanMatch
  interfaces: WanRuleInterface[]
}

const BLANK_MATCH: WanMatch = {
  address: '',
  port: '',
  addressGroup: '',
  networkGroup: '',
  domainGroup: '',
  portGroup: '',
}

const MATCH_PATHS: FieldPaths<WanMatch> = {
  address: ['address'],
  port: ['port'],
  addressGroup: ['group', 'address-group'],
  networkGroup: ['group', 'network-group'],
  domainGroup: ['group', 'domain-group'],
  portGroup: ['group', 'port-group'],
}

export const BLANK_WAN_RULE: WanRule = {
  number: '',
  description: '',
  inboundInterface: '',
  protocol: '',
  exclude: false,
  failover: false,
  perPacket: false,
  limited: false,
  limitRate: '',
  limitPeriod: '',
  limitBurst: '',
  limitThreshold: '',
  source: BLANK_MATCH,
  destination: BLANK_MATCH,
  interfaces: [],
}

const RULE_PATHS: FieldPaths<Omit<WanRule, 'number' | 'source' | 'destination' | 'interfaces'>> = {
  description: ['description'],
  inboundInterface: ['inbound-interface'],
  protocol: ['protocol'],
  exclude: ['exclude'],
  failover: ['failover'],
  perPacket: ['per-packet-balancing'],
  limited: ['limit'],
  limitRate: ['limit', 'rate'],
  limitPeriod: ['limit', 'period'],
  limitBurst: ['limit', 'burst'],
  limitThreshold: ['limit', 'threshold'],
}

const RULE_INTERFACES = {
  id: 'name' as const,
  blank: { weight: '' },
  fields: { weight: ['weight'] },
}

export const parseWanRules = (loadBalancing: unknown): WanRule[] =>
  childEntries(child(loadBalancing, 'wan'), 'rule').map(([number, node]) => ({
    ...readFields(node, BLANK_WAN_RULE, RULE_PATHS),
    number,
    source: readFields(child(node, 'source'), BLANK_MATCH, MATCH_PATHS),
    destination: readFields(child(node, 'destination'), BLANK_MATCH, MATCH_PATHS),
    interfaces: readEntries<WanRuleInterface, 'name'>(child(node, 'interface'), RULE_INTERFACES),
  }))

export function wanRuleToOps(before: WanRule | undefined, after: WanRule): ConfigOp[] {
  const path = wanRulePath(after.number.trim())
  const old = before ?? BLANK_WAN_RULE
  // VyOS doesn't accept failover or a limit for excluded traffic.
  const failover = after.failover && !after.exclude
  const limited = after.limited && !after.exclude
  const values = {
    ...after,
    failover,
    limited,
    ...(!limited && { limitRate: '', limitPeriod: '', limitBurst: '', limitThreshold: '' }),
  }
  return [
    ...fieldOps(path, old, values, RULE_PATHS, [['limit']]),
    ...fieldOps([...path, 'source'], old.source, after.source, MATCH_PATHS),
    ...fieldOps([...path, 'destination'], old.destination, after.destination, MATCH_PATHS),
    ...entryOps<WanRuleInterface, 'name'>({
      ...RULE_INTERFACES,
      path: [...path, 'interface'],
      before: old.interfaces,
      after: after.interfaces,
    }),
  ]
}

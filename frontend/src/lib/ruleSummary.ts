import { asArray, child, hasOtherKeys, isRecord } from './configTree'
import type { FirewallRule } from './firewallTypes'

export const OTHER_CONDITIONS = 'other conditions'

interface Match {
  address?: string
  port?: string
  addressGroup?: string
  networkGroup?: string
  portGroup?: string
  macAddress?: string
  macGroup?: string
  domainGroup?: string
  /** Whether it has conditions besides these. */
  other: boolean
}

/** The source or destination of a firewall or NAT rule, in short. */
export function summarizeMatch(match: Match): string {
  const groups = [match.addressGroup, match.networkGroup, match.portGroup, match.macGroup, match.domainGroup]
  const parts = [
    match.address,
    match.port && `:${match.port}`,
    match.macAddress,
    ...groups.map((group) => group && `grp:${group}`),
    match.other && OTHER_CONDITIONS,
  ]
  return parts.filter(Boolean).join(' ') || 'any'
}

/** An interface or a group of them that a rule matches. */
export function summarizeInterface(node: unknown): string | undefined {
  const { name, group } = isRecord(node) ? node : {}
  return [name, group && `grp:${group}`].filter(Boolean).join(' ') || undefined
}

const SHOWN_ELSEWHERE = ['action', 'description', 'disable', 'jump-target', 'protocol', 'source', 'destination']
const SHOWN_HERE = ['inbound-interface', 'outbound-interface', 'icmp', 'icmpv6', 'state']
// These change what happens to a packet, not which packets match.
const NO_CONDITIONS = [
  'add-address-to-group',
  'log',
  'log-options',
  'offload-target',
  'queue',
  'queue-options',
  'set',
  'synproxy',
]
const PARTLY_IN_FORM = [
  ['inbound-interface', 'name'],
  ['outbound-interface', 'name'],
  ['icmp', 'type-name'],
  ['icmpv6', 'type-name'],
]
const KNOWN = [...SHOWN_ELSEWHERE, ...SHOWN_HERE, ...NO_CONDITIONS]

/** Whether a firewall rule has conditions that its form doesn't show. */
export function hasOtherConditions({ raw, source, destination }: FirewallRule): boolean {
  return (
    hasOtherKeys(raw, KNOWN.filter((key) => key !== 'state')) ||
    PARTLY_IN_FORM.some(([node, leaf]) => hasOtherKeys(child(raw, node), [leaf])) ||
    source.other ||
    destination.other ||
    !!destination.macAddress ||
    !!destination.macGroup
  )
}

/** What a firewall rule matches besides protocol, source and destination.
 * Whatever this app doesn't know counts as a condition, so that a rule never
 * looks less restricted than it is. */
export function summarizeConditions(rule: unknown): string {
  const inbound = summarizeInterface(child(rule, 'inbound-interface'))
  const outbound = summarizeInterface(child(rule, 'outbound-interface'))
  const icmp = child(rule, 'icmp') ?? child(rule, 'icmpv6')
  const icmpType = child(icmp, 'type-name')
  const state = child(rule, 'state')
  const states = isRecord(state) ? Object.keys(state) : asArray(state)

  return [
    inbound && `from ${inbound}`,
    outbound && `to ${outbound}`,
    icmpType && `ICMP ${icmpType}`,
    states.length > 0 && `state ${states.join(' or ')}`,
    (hasOtherKeys(rule, KNOWN) || hasOtherKeys(icmp, ['type-name'])) && OTHER_CONDITIONS,
  ]
    .filter(Boolean)
    .join(', ')
}

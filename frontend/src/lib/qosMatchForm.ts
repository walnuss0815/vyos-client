import { entryOps, fieldOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export const qosMatchGroupPath = (name: string) => ['qos', 'traffic-match-group', name]

// --- conditions, of classes and match groups -------------------------------------

/** The conditions for one IP version. */
export interface QosIpMatch {
  sourceAddress: string
  sourcePort: string
  destinationAddress: string
  destinationPort: string
  protocol: string
  dscp: string
  maxLength: string
  ack: boolean
  syn: boolean
}

export interface QosMatch {
  name: string
  description: string
  ip: QosIpMatch
  ipv6: QosIpMatch
  interface: string
  vlan: string
  mark: string
  etherSource: string
  etherDestination: string
  etherProtocol: string
}

type OtherConditions = Omit<QosMatch, 'name' | 'ip' | 'ipv6'>

const BLANK_IP: QosIpMatch = {
  sourceAddress: '',
  sourcePort: '',
  destinationAddress: '',
  destinationPort: '',
  protocol: '',
  dscp: '',
  maxLength: '',
  ack: false,
  syn: false,
}

const IP_PATHS: FieldPaths<QosIpMatch> = {
  sourceAddress: ['source', 'address'],
  sourcePort: ['source', 'port'],
  destinationAddress: ['destination', 'address'],
  destinationPort: ['destination', 'port'],
  protocol: ['protocol'],
  dscp: ['dscp'],
  maxLength: ['max-length'],
  ack: ['tcp', 'ack'],
  syn: ['tcp', 'syn'],
}

export const BLANK_QOS_MATCH: QosMatch = {
  name: '',
  description: '',
  ip: BLANK_IP,
  ipv6: BLANK_IP,
  interface: '',
  vlan: '',
  mark: '',
  etherSource: '',
  etherDestination: '',
  etherProtocol: '',
}

const OTHER_PATHS: FieldPaths<OtherConditions> = {
  description: ['description'],
  interface: ['interface'],
  vlan: ['vif'],
  mark: ['mark'],
  etherSource: ['ether', 'source'],
  etherDestination: ['ether', 'destination'],
  etherProtocol: ['ether', 'protocol'],
}

/** The conditions below a class or a match group. */
export const parseQosMatches = (node: unknown): QosMatch[] =>
  childEntries(node, 'match').map(([name, match]) => ({
    ...readFields<OtherConditions>(match, BLANK_QOS_MATCH, OTHER_PATHS),
    name,
    ip: readFields(child(match, 'ip'), BLANK_IP, IP_PATHS),
    ipv6: readFields(child(match, 'ipv6'), BLANK_IP, IP_PATHS),
  }))

export function qosMatchOps(path: string[], before: QosMatch[], after: QosMatch[]): ConfigOp[] {
  return [
    ...entryOps<Omit<QosMatch, 'ip' | 'ipv6'>, 'name'>({
      path: [...path, 'match'],
      id: 'name',
      before,
      after,
      blank: BLANK_QOS_MATCH,
      fields: OTHER_PATHS,
      nodes: [['ether']],
    }),
    ...after.flatMap((match) => {
      const name = match.name.trim()
      const old = before.find((other) => other.name === name) ?? BLANK_QOS_MATCH
      // VyOS doesn't accept both, and an empty one counts too.
      return (['ip', 'ipv6'] as const).flatMap((family) =>
        fieldOps([...path, 'match', name, family], old[family], match[family], IP_PATHS, [[]]),
      )
    }),
  ]
}

export const hasIpConditions = (match: QosIpMatch) => Object.values(match).some(Boolean)

/** Such as "tcp to 192.0.2.0/24:443, DSCP EF". */
export function describeQosMatch(match: QosMatch): string {
  const { ip, ipv6, vlan, mark, etherSource, etherDestination, etherProtocol } = match
  const ether = [etherProtocol, etherSource && `from ${etherSource}`, etherDestination && `to ${etherDestination}`]
  const parts = [
    describeIpMatch(ip),
    hasIpConditions(ipv6) && `IPv6 ${describeIpMatch(ipv6)}`,
    match.interface && `in ${match.interface}`,
    vlan && `VLAN ${vlan}`,
    mark && `mark ${mark}`,
    ether.some(Boolean) && `Ethernet ${ether.filter(Boolean).join(' ')}`,
  ]
  return parts.filter(Boolean).join(', ') || 'no conditions'
}

function describeIpMatch(match: QosIpMatch): string {
  const end = (address: string, port: string) => address + (port && `:${port}`)
  const source = end(match.sourceAddress, match.sourcePort)
  const destination = end(match.destinationAddress, match.destinationPort)
  const flow = [match.protocol, source && `from ${source}`, destination && `to ${destination}`]
  const parts = [
    flow.filter(Boolean).join(' '),
    match.dscp && `DSCP ${match.dscp}`,
    match.maxLength && `up to ${match.maxLength} bytes`,
    match.syn && 'SYN',
    match.ack && 'ACK',
  ]
  return parts.filter(Boolean).join(', ')
}

// --- match groups ----------------------------------------------------------------

export interface QosMatchGroup {
  name: string
  description: string
  /** Other groups whose conditions belong to this one too. */
  groups: string[]
  matches: QosMatch[]
}

export const BLANK_QOS_MATCH_GROUP: QosMatchGroup = { name: '', description: '', groups: [], matches: [] }

const GROUP_PATHS: FieldPaths<Omit<QosMatchGroup, 'name' | 'matches'>> = {
  description: ['description'],
  groups: ['match-group'],
}

export const parseQosMatchGroups = (qos: unknown): QosMatchGroup[] =>
  childEntries(qos, 'traffic-match-group').map(([name, node]) => ({
    ...readFields(node, BLANK_QOS_MATCH_GROUP, GROUP_PATHS),
    name,
    matches: parseQosMatches(node),
  }))

export const qosMatchGroupToOps = (before: QosMatchGroup | undefined, after: QosMatchGroup): ConfigOp[] => [
  ...entryOps<Omit<QosMatchGroup, 'matches'>, 'name'>({
    path: ['qos', 'traffic-match-group'],
    id: 'name',
    before: before ? [before] : [],
    after: [after],
    blank: BLANK_QOS_MATCH_GROUP,
    fields: GROUP_PATHS,
  }),
  ...qosMatchOps(qosMatchGroupPath(after.name.trim()), before?.matches ?? [], after.matches),
]

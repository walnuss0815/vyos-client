import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import { LISTEN_BLANK, LISTEN_PATHS, monitoringPath, type ListenValues } from './serviceMonitoringForm'
import type { ConfigOp } from './vyosApi'

/** The exporter doesn't start with a type that it doesn't know, although VyOS
 * accepts it. */
export const DNS_QUERY_TYPES = [
  'A',
  'AAAA',
  'ANY',
  'CAA',
  'CNAME',
  'DNSKEY',
  'DS',
  'HTTPS',
  'MX',
  'NAPTR',
  'NS',
  'PTR',
  'SOA',
  'SRV',
  'TLSA',
  'TXT',
]

interface ProbeFields {
  protocol: string
  fallback: boolean
  timeout: string
}

export interface PingProbe extends ProbeFields {
  name: string
}

export interface DnsProbe extends ProbeFields {
  name: string
  queryName: string
  queryType: string
}

export interface BlackboxValues extends ListenValues {
  pings: PingProbe[]
  dns: DnsProbe[]
}

const PROBE_BLANK: ProbeFields = { protocol: '', fallback: false, timeout: '' }
const PROBE_PATHS: FieldPaths<ProbeFields> = {
  protocol: ['preferred-ip-protocol'],
  fallback: ['ip-protocol-fallback'],
  timeout: ['timeout'],
}

const PINGS = { id: 'name' as const, blank: PROBE_BLANK, fields: PROBE_PATHS }
const DNS = {
  id: 'name' as const,
  blank: { ...PROBE_BLANK, queryName: '', queryType: '' },
  fields: { ...PROBE_PATHS, queryName: ['query-name'], queryType: ['query-type'] },
}

/** A new one works for hosts with only IPv4 or IPv6. */
export const newPing = (): PingProbe => ({ ...PROBE_BLANK, name: '', fallback: true })
export const newDnsProbe = (): DnsProbe => ({ ...DNS.blank, name: '', fallback: true, queryType: 'A' })

export const blackboxPath = (...rest: string[]) => monitoringPath('prometheus', 'blackbox-exporter', ...rest)

export function parseBlackbox(node: unknown): BlackboxValues & { enabled: boolean } {
  const list = (kind: string) => child(child(child(node, 'modules'), kind), 'name')
  return {
    ...readFields(node, LISTEN_BLANK, LISTEN_PATHS),
    enabled: node !== undefined,
    pings: readEntries<PingProbe, 'name'>(list('icmp'), PINGS),
    dns: readEntries<DnsProbe, 'name'>(list('dns'), DNS),
  }
}

export function blackboxToOps(before: BlackboxValues, after: BlackboxValues): ConfigOp[] {
  return [
    ...fieldOps<ListenValues>(blackboxPath(), before, after, LISTEN_PATHS),
    ...entryOps<PingProbe, 'name'>({
      path: blackboxPath('modules', 'icmp', 'name'),
      before: before.pings,
      after: after.pings,
      ...PINGS,
    }),
    ...entryOps<DnsProbe, 'name'>({
      path: blackboxPath('modules', 'dns', 'name'),
      before: before.dns,
      after: after.dns,
      ...DNS,
    }),
  ]
}

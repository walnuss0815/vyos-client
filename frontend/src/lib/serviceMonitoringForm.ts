import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child, isFlagPresent } from './configTree'
import type { ConfigOp } from './vyosApi'

/** Where a monitoring server reaches the router. */
export interface ListenValues {
  listenAddresses: string[]
  port: string
  vrf: string
}

export const LISTEN_BLANK: ListenValues = { listenAddresses: [], port: '', vrf: '' }
export const LISTEN_PATHS: FieldPaths<ListenValues> = {
  listenAddresses: ['listen-address'],
  port: ['port'],
  vrf: ['vrf'],
}

export const monitoringPath = (...rest: string[]) => ['service', 'monitoring', ...rest]

// --- Prometheus node exporter

export interface NodeExporterValues extends ListenValues {
  textfile: boolean
}

const NODE_EXPORTER_PATHS: FieldPaths<NodeExporterValues> = {
  ...LISTEN_PATHS,
  textfile: ['collectors', 'textfile'],
}

export const nodeExporterPath = () => monitoringPath('prometheus', 'node-exporter')

export function parseNodeExporter(node: unknown): NodeExporterValues & { enabled: boolean } {
  return { ...readFields(node, { ...LISTEN_BLANK, textfile: false }, NODE_EXPORTER_PATHS), enabled: node !== undefined }
}

export function nodeExporterToOps(before: NodeExporterValues, after: NodeExporterValues): ConfigOp[] {
  return fieldOps(nodeExporterPath(), before, after, NODE_EXPORTER_PATHS)
}

// --- Prometheus FRR exporter

export const PEER_DESCRIPTION_FORMATS = ['json', 'plain-text']

export interface FrrExporterValues extends ListenValues {
  bgpFilteredPrefixes: boolean
  bgpAdvertisedPrefixes: boolean
  bgpPeerDescription: string
  bgpPeerGroup: boolean
  bgpPeerHostname: boolean
  bgpPeerType: boolean
  bgpL2Vpn: boolean
  ospfInstances: string[]
  pim: boolean
  detailedRoutes: boolean
}

const FRR_EXPORTER_BLANK: FrrExporterValues = {
  ...LISTEN_BLANK,
  bgpFilteredPrefixes: false,
  bgpAdvertisedPrefixes: false,
  bgpPeerDescription: '',
  bgpPeerGroup: false,
  bgpPeerHostname: false,
  bgpPeerType: false,
  bgpL2Vpn: false,
  ospfInstances: [],
  pim: false,
  detailedRoutes: false,
}

const FRR_EXPORTER_PATHS: FieldPaths<FrrExporterValues> = {
  ...LISTEN_PATHS,
  bgpFilteredPrefixes: ['collector', 'bgp', 'accept-filtered-prefixes'],
  bgpAdvertisedPrefixes: ['collector', 'bgp', 'advertised-prefixes'],
  bgpPeerDescription: ['collector', 'bgp', 'peer-description'],
  bgpPeerGroup: ['collector', 'bgp', 'peer-group'],
  bgpPeerHostname: ['collector', 'bgp', 'peer-hostname'],
  bgpPeerType: ['collector', 'bgp', 'peer-type'],
  bgpL2Vpn: ['collector', 'bgp-l2-vpn'],
  ospfInstances: ['collector', 'ospf-instance'],
  pim: ['collector', 'pim'],
  detailedRoutes: ['collector', 'detailed-routes'],
}

export const frrExporterPath = () => monitoringPath('prometheus', 'frr-exporter')

export function parseFrrExporter(node: unknown): FrrExporterValues & { enabled: boolean } {
  return { ...readFields(node, FRR_EXPORTER_BLANK, FRR_EXPORTER_PATHS), enabled: node !== undefined }
}

export function frrExporterToOps(before: FrrExporterValues, after: FrrExporterValues): ConfigOp[] {
  return fieldOps(frrExporterPath(), before, after, FRR_EXPORTER_PATHS)
}

// --- Zabbix agent

export const ZABBIX_DEBUG_LEVELS = ['basic', 'critical', 'error', 'warning', 'debug', 'extended-debug']

interface ZabbixActiveServer {
  address: string
  port: string
}

interface ZabbixFields extends ListenValues {
  servers: string[]
  hostName: string
  /** Has no field: it is set and removed together with the key. */
  authMode: string
  pskId: string
  pskSecret: Secret
  directory: string
  timeout: string
  bufferFlushInterval: string
  bufferSize: string
  debugLevel: string
  logSize: string
  logRemoteCommands: boolean
}

export interface ZabbixAgentValues extends ZabbixFields {
  activeServers: ZabbixActiveServer[]
  hasPskSecret: boolean
}

const ZABBIX_BLANK: ZabbixFields = {
  ...LISTEN_BLANK,
  servers: [],
  hostName: '',
  authMode: '',
  pskId: '',
  pskSecret: undefined,
  directory: '',
  timeout: '',
  bufferFlushInterval: '',
  bufferSize: '',
  debugLevel: '',
  logSize: '',
  logRemoteCommands: false,
}

const ZABBIX_PATHS: FieldPaths<ZabbixFields> = {
  ...LISTEN_PATHS,
  servers: ['server'],
  hostName: ['host-name'],
  authMode: ['authentication', 'mode'],
  pskId: ['authentication', 'psk', 'id'],
  pskSecret: ['authentication', 'psk', 'secret'],
  directory: ['directory'],
  timeout: ['timeout'],
  bufferFlushInterval: ['limits', 'buffer-flush-interval'],
  bufferSize: ['limits', 'buffer-size'],
  debugLevel: ['log', 'debug-level'],
  logSize: ['log', 'size'],
  logRemoteCommands: ['log', 'remote-commands'],
}

const ACTIVE_SERVER = { id: 'address' as const, blank: { port: '' }, fields: { port: ['port'] } }

export const zabbixAgentPath = () => monitoringPath('zabbix-agent')

export function parseZabbixAgent(node: unknown): ZabbixAgentValues & { enabled: boolean } {
  return {
    ...readFields(node, ZABBIX_BLANK, ZABBIX_PATHS),
    enabled: node !== undefined,
    activeServers: readEntries<ZabbixActiveServer, 'address'>(child(node, 'server-active'), ACTIVE_SERVER),
    hasPskSecret: isFlagPresent(child(child(node, 'authentication'), 'psk'), 'secret'),
  }
}

/** Whether there will be a secret after the change. */
export function hasZabbixSecret({ pskSecret, hasPskSecret }: ZabbixAgentValues): boolean {
  return pskSecret === undefined ? hasPskSecret : !!pskSecret?.trim()
}

/** Without its mode, VyOS ignores the key and the agent runs unencrypted. */
function authModeAfter(before: ZabbixAgentValues, after: ZabbixAgentValues): string {
  const isSame = after.pskId.trim() === before.pskId && after.pskSecret === before.pskSecret
  if (isSame) return before.authMode
  return after.pskId.trim() || hasZabbixSecret(after) ? 'pre-shared-secret' : ''
}

export function zabbixAgentToOps(before: ZabbixAgentValues, after: ZabbixAgentValues): ConfigOp[] {
  return [
    ...fieldOps<ZabbixFields>(
      zabbixAgentPath(),
      before,
      { ...after, authMode: authModeAfter(before, after) },
      ZABBIX_PATHS,
    ),
    ...entryOps<ZabbixActiveServer, 'address'>({
      path: [...zabbixAgentPath(), 'server-active'],
      before: before.activeServers,
      after: after.activeServers,
      ...ACTIVE_SERVER,
    }),
  ]
}

// --- Network events

export const NETWORK_EVENT_LOG_LEVELS = ['info', 'debug']

export interface NetworkEventValues {
  route: boolean
  link: boolean
  addr: boolean
  neigh: boolean
  rule: boolean
  queueSize: string
  logLevel: string
}

const NETWORK_EVENT_BLANK: NetworkEventValues = {
  route: false,
  link: false,
  addr: false,
  neigh: false,
  rule: false,
  queueSize: '',
  logLevel: '',
}

const NETWORK_EVENT_PATHS: FieldPaths<NetworkEventValues> = {
  route: ['event', 'route'],
  link: ['event', 'link'],
  addr: ['event', 'addr'],
  neigh: ['event', 'neigh'],
  rule: ['event', 'rule'],
  queueSize: ['queue-size'],
  logLevel: ['log-level'],
}

export const networkEventPath = () => monitoringPath('network-event')

export function parseNetworkEvent(node: unknown): NetworkEventValues & { enabled: boolean } {
  return { ...readFields(node, NETWORK_EVENT_BLANK, NETWORK_EVENT_PATHS), enabled: node !== undefined }
}

export function networkEventToOps(before: NetworkEventValues, after: NetworkEventValues): ConfigOp[] {
  return fieldOps(networkEventPath(), before, after, NETWORK_EVENT_PATHS)
}

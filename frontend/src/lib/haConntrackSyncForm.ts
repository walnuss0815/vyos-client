import { entryOps, fieldOps, readFields, type FieldPaths } from './configOps'
import { asString, child, isRecord } from './configTree'
import type { ConfigOp } from './vyosApi'

export const CONNTRACK_SYNC_PROTOCOLS = ['tcp', 'udp', 'icmp', 'icmp6', 'sctp', 'dccp']
export const EXPECT_SYNC_PROTOCOLS = ['all', 'ftp', 'sip', 'h323', 'nfs', 'sqlnet']

export interface ConntrackSyncInterface {
  name: string
  peer: string
  port: string
}

export interface ConntrackSyncValues {
  syncGroup: string
  interfaces: ConntrackSyncInterface[]
  multicastGroup: string
  listenAddresses: string[]
  protocols: string[]
  expectProtocols: string[]
  ignoreAddresses: string[]
  disableExternalCache: boolean
  disableSyslog: boolean
  startupResync: boolean
  purgeTimeout: string
  eventQueueSize: string
  syncQueueSize: string
}

export interface ConntrackSync extends ConntrackSyncValues {
  enabled: boolean
}

const BLANK: ConntrackSyncValues = {
  syncGroup: '',
  interfaces: [],
  multicastGroup: '',
  listenAddresses: [],
  protocols: [],
  expectProtocols: [],
  ignoreAddresses: [],
  disableExternalCache: false,
  disableSyslog: false,
  startupResync: false,
  purgeTimeout: '',
  eventQueueSize: '',
  syncQueueSize: '',
}

const PATHS: FieldPaths<ConntrackSyncValues> = {
  syncGroup: ['failover-mechanism', 'vrrp', 'sync-group'],
  multicastGroup: ['mcast-group'],
  listenAddresses: ['listen-address'],
  protocols: ['accept-protocol'],
  expectProtocols: ['expect-sync'],
  ignoreAddresses: ['ignore-address'],
  disableExternalCache: ['disable-external-cache'],
  disableSyslog: ['disable-syslog'],
  startupResync: ['startup-resync'],
  purgeTimeout: ['purge-timeout'],
  eventQueueSize: ['event-listen-queue-size'],
  syncQueueSize: ['sync-queue-size'],
}

export const conntrackSyncPath = () => ['service', 'conntrack-sync']

export function parseConntrackSync(node: unknown): ConntrackSync {
  const interfaces = child(node, 'interface')
  return {
    ...readFields(node, BLANK, PATHS),
    enabled: node !== undefined,
    interfaces: Object.entries(isRecord(interfaces) ? interfaces : {}).map(([name, options]) => ({
      name,
      peer: asString(child(options, 'peer')) ?? '',
      port: asString(child(options, 'port')) ?? '',
    })),
  }
}

export function conntrackSyncToOps(before: ConntrackSyncValues, after: ConntrackSyncValues): ConfigOp[] {
  return [
    ...fieldOps(conntrackSyncPath(), before, after, PATHS),
    ...entryOps({
      path: [...conntrackSyncPath(), 'interface'],
      id: 'name',
      before: before.interfaces,
      after: after.interfaces,
      blank: { peer: '', port: '' },
      fields: { peer: ['peer'], port: ['port'] },
    }),
  ]
}

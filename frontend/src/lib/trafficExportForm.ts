import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, isFlagPresent } from './configTree'
import type { ConfigOp } from './vyosApi'

// --- NetFlow -------------------------------------------------------------------

export const netflowPath = (...rest: string[]) => ['system', 'flow-accounting', ...rest]

export interface NetflowServer {
  address: string
  port: string
  sourceAddress: string
  sourceInterface: string
}

interface NetflowFields {
  interfaces: string[]
  egress: boolean
  version: string
  samplingRate: string
  activeTimeout: string
  inactiveTimeout: string
  maxFlows: string
  engineId: string
  vrf: string
}

export interface NetflowValues extends NetflowFields {
  servers: NetflowServer[]
}

export type Netflow = NetflowValues & { enabled: boolean }

const BLANK_NETFLOW: NetflowFields = {
  interfaces: [],
  egress: false,
  version: '',
  samplingRate: '',
  activeTimeout: '',
  inactiveTimeout: '',
  maxFlows: '',
  engineId: '',
  vrf: '',
}

const NETFLOW_PATHS: FieldPaths<NetflowFields> = {
  interfaces: ['netflow', 'interface'],
  egress: ['enable-egress'],
  version: ['netflow', 'version'],
  samplingRate: ['netflow', 'sampling-rate'],
  activeTimeout: ['netflow', 'active-timeout'],
  inactiveTimeout: ['netflow', 'inactive-timeout'],
  maxFlows: ['netflow', 'max-flows'],
  engineId: ['netflow', 'engine-id'],
  vrf: ['vrf'],
}

const NETFLOW_SERVERS = {
  id: 'address' as const,
  blank: { port: '', sourceAddress: '', sourceInterface: '' },
  fields: { port: ['port'], sourceAddress: ['source-address'], sourceInterface: ['source-interface'] },
}

export const blankNetflowServer = (): NetflowServer => ({ address: '', ...NETFLOW_SERVERS.blank })

export function parseNetflow(system: unknown): Netflow {
  const node = child(system, 'flow-accounting')
  return {
    ...readFields(node, BLANK_NETFLOW, NETFLOW_PATHS),
    enabled: node !== undefined,
    servers: readEntries<NetflowServer, 'address'>(child(child(node, 'netflow'), 'server'), NETFLOW_SERVERS),
  }
}

export const netflowToOps = (before: NetflowValues, after: NetflowValues): ConfigOp[] => [
  ...fieldOps<NetflowFields>(netflowPath(), before, after, NETFLOW_PATHS),
  ...entryOps<NetflowServer, 'address'>({
    ...NETFLOW_SERVERS,
    path: netflowPath('netflow', 'server'),
    before: before.servers,
    after: after.servers,
  }),
]

// --- sFlow ---------------------------------------------------------------------

export const sflowPath = (...rest: string[]) => ['system', 'sflow', ...rest]

export interface SflowServer {
  address: string
  port: string
}

interface SflowFields {
  interfaces: string[]
  egress: boolean
  samplingRate: string
  polling: string
  dropLimit: string
  agentAddress: string
  agentInterface: string
  vrf: string
}

export interface SflowValues extends SflowFields {
  servers: SflowServer[]
}

export type Sflow = SflowValues & {
  enabled: boolean
  /** With the VPP dataplane, VyOS doesn't need an interface here. */
  usesVpp: boolean
}

const BLANK_SFLOW: SflowFields = {
  interfaces: [],
  egress: false,
  samplingRate: '',
  polling: '',
  dropLimit: '',
  agentAddress: '',
  agentInterface: '',
  vrf: '',
}

const SFLOW_PATHS: FieldPaths<SflowFields> = {
  interfaces: ['interface'],
  egress: ['enable-egress'],
  samplingRate: ['sampling-rate'],
  polling: ['polling'],
  dropLimit: ['drop-monitor-limit'],
  agentAddress: ['agent-address'],
  agentInterface: ['agent-interface'],
  vrf: ['vrf'],
}

const SFLOW_SERVERS = { id: 'address' as const, blank: { port: '' }, fields: { port: ['port'] } }

export function parseSflow(system: unknown): Sflow {
  const node = child(system, 'sflow')
  return {
    ...readFields(node, BLANK_SFLOW, SFLOW_PATHS),
    enabled: node !== undefined,
    usesVpp: isFlagPresent(node, 'vpp'),
    servers: readEntries<SflowServer, 'address'>(child(node, 'server'), SFLOW_SERVERS),
  }
}

export const sflowToOps = (before: SflowValues, after: SflowValues): ConfigOp[] => [
  ...fieldOps<SflowFields>(sflowPath(), before, after, SFLOW_PATHS),
  ...entryOps<SflowServer, 'address'>({
    ...SFLOW_SERVERS,
    path: sflowPath('server'),
    before: before.servers,
    after: after.servers,
  }),
]

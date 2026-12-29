import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export const VIRTUAL_SERVER_ALGORITHMS = [
  'round-robin',
  'weighted-round-robin',
  'least-connection',
  'weighted-least-connection',
  'source-hashing',
  'destination-hashing',
  'locality-based-least-connection',
]

export interface RealServer {
  address: string
  port: string
  connectionTimeout: string
  healthScript: string
}

export interface VirtualServer {
  name: string
  address: string
  port: string
  /** Set by a policy route, instead of an address and a port. */
  mark: string
  protocol: string
  algorithm: string
  forwardMethod: string
  persistence: string
  checkInterval: string
  servers: RealServer[]
}

export const BLANK_VIRTUAL_SERVER: VirtualServer = {
  name: '',
  address: '',
  port: '',
  mark: '',
  protocol: '',
  algorithm: '',
  forwardMethod: '',
  persistence: '',
  checkInterval: '',
  servers: [],
}

const PATHS: FieldPaths<Omit<VirtualServer, 'name' | 'servers'>> = {
  address: ['address'],
  port: ['port'],
  mark: ['fwmark'],
  protocol: ['protocol'],
  algorithm: ['algorithm'],
  forwardMethod: ['forward-method'],
  persistence: ['persistence-timeout'],
  checkInterval: ['delay-loop'],
}

const SERVERS = {
  id: 'address' as const,
  blank: { port: '', connectionTimeout: '', healthScript: '' },
  fields: { port: ['port'], connectionTimeout: ['connection-timeout'], healthScript: ['health-check', 'script'] },
}

export const newRealServer = (): RealServer => ({ address: '', ...SERVERS.blank })

export const virtualServerPath = (name: string) => ['high-availability', 'virtual-server', name]

export const parseVirtualServers = (tree: unknown): VirtualServer[] =>
  childEntries(tree, 'virtual-server').map(([name, node]) => ({
    ...readFields(node, BLANK_VIRTUAL_SERVER, PATHS),
    name,
    servers: readEntries<RealServer, 'address'>(child(node, 'real-server'), SERVERS),
  }))

export function virtualServerToOps(before: VirtualServer | undefined, after: VirtualServer): ConfigOp[] {
  const path = virtualServerPath(after.name.trim())
  const old = before ?? BLANK_VIRTUAL_SERVER
  return [
    ...fieldOps(path, old, after, PATHS),
    ...entryOps<RealServer, 'address'>({
      path: [...path, 'real-server'],
      before: old.servers,
      after: after.servers,
      ...SERVERS,
    }),
  ]
}

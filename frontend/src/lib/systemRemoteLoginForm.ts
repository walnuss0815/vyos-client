import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child } from './configTree'
import { loginPath } from './systemLoginForm'
import type { ConfigOp } from './vyosApi'

// Logins that are checked by a RADIUS or TACACS+ server. Both have the same
// options, except for the timeout: RADIUS has one for each server.

export type RemoteLoginKind = 'radius' | 'tacacs'

export interface LoginServer {
  address: string
  key: Secret
  port: string
  disabled: boolean
  /** Only RADIUS. */
  timeout: string
  priority: string
  isSet: { key: boolean }
}

export interface RemoteLoginValues {
  servers: LoginServer[]
  /** mandatory or optional. */
  mode: string
  vrf: string
  /** Only RADIUS: one of each family. */
  sourceAddresses: string[]
  /** Only TACACS+. */
  sourceAddress: string
  timeout: string
}

export interface RemoteLogin extends RemoteLoginValues {
  enabled: boolean
}

export const blankLoginServer = (): LoginServer => ({
  address: '',
  key: undefined,
  port: '',
  disabled: false,
  timeout: '',
  priority: '',
  isSet: { key: false },
})

type ServerFields = Omit<LoginServer, 'address'>

const SERVER_PATHS: FieldPaths<ServerFields> = {
  key: ['key'],
  port: ['port'],
  disabled: ['disable'],
  timeout: ['timeout'],
  priority: ['priority'],
}

interface RadiusFields {
  mode: string
  vrf: string
  sourceAddresses: string[]
}

const RADIUS_PATHS: FieldPaths<RadiusFields> = {
  mode: ['security-mode'],
  vrf: ['vrf'],
  sourceAddresses: ['source-address'],
}

interface TacacsFields {
  mode: string
  vrf: string
  sourceAddress: string
  timeout: string
}

const TACACS_PATHS: FieldPaths<TacacsFields> = {
  mode: ['security-mode'],
  vrf: ['vrf'],
  sourceAddress: ['source-address'],
  timeout: ['timeout'],
}

const BLANK = { mode: '', vrf: '', sourceAddresses: [], sourceAddress: '', timeout: '' }

export function parseRemoteLogin(system: unknown, kind: RemoteLoginKind): RemoteLogin {
  const node = child(child(system, 'login'), kind)
  const servers = child(node, 'server')
  const { address: _, ...blank } = blankLoginServer()
  return {
    enabled: node !== undefined,
    ...BLANK,
    ...(kind === 'radius'
      ? readFields<RadiusFields>(node, BLANK, RADIUS_PATHS)
      : readFields<TacacsFields>(node, BLANK, TACACS_PATHS)),
    servers: readEntries<LoginServer, 'address'>(servers, {
      id: 'address',
      blank,
      fields: SERVER_PATHS,
    }).map((server) => ({ ...server, isSet: { key: child(child(servers, server.address), 'key') !== undefined } })),
  }
}

export function remoteLoginToOps(kind: RemoteLoginKind, before: RemoteLoginValues, after: RemoteLoginValues): ConfigOp[] {
  return [
    ...entryOps<LoginServer, 'address'>({
      path: loginPath(kind, 'server'),
      id: 'address',
      before: before.servers,
      after: after.servers,
      blank: blankLoginServer(),
      fields: SERVER_PATHS,
    }),
    ...(kind === 'radius'
      ? fieldOps<RadiusFields>(loginPath(kind), before, after, RADIUS_PATHS)
      : fieldOps<TacacsFields>(loginPath(kind), before, after, TACACS_PATHS)),
  ]
}

/** What VyOS doesn't accept about the servers as a whole. */
export function serversError(kind: RemoteLoginKind, servers: LoginServer[]): string | undefined {
  const active = servers.filter((server) => !server.disabled)
  if (servers.length === 0) return 'Add a server.'
  if (active.length === 0) return 'At least one server must not be disabled.'
  if (active.length > 8) return 'VyOS uses at most 8 servers. Remove or disable the others.'
  const seconds = active.reduce((sum, { timeout }) => sum + Number(timeout || 2), 0)
  if (kind === 'radius' && seconds > 50) return 'The timeouts of all servers together must not exceed 50 seconds.'
}

import { entryOps, fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, entriesOf } from './configTree'
import {
  blankX509,
  parseVpnUsers,
  parseX509,
  USERS_NODE,
  vpnUsersToOps,
  x509ToOps,
  type VpnUser,
  type X509Values,
} from './vpnAuthForm'
import { ipsecPath } from './vpnIpsecForm'
import type { ConfigOp } from './vyosApi'

export const remoteAccessPath = (...rest: string[]) => ipsecPath('remote-access', ...rest)
export const connectionPath = (name: string, ...rest: string[]) => remoteAccessPath('connection', name, ...rest)

export const remoteAccessNode = (vpn: unknown) => child(child(vpn, 'ipsec'), 'remote-access')

// --- connections ----------------------------------------------------------------

export interface Connection {
  name: string
  description: string
  disabled: boolean
  localAddress: string
  ikeGroup: string
  espGroup: string
  /** x509 if empty. */
  serverMode: string
  preSharedSecret: Secret
  x509: X509Values
  /** eap-mschapv2 if empty. */
  clientMode: string
  eapId: string
  users: VpnUser[]
  pools: string[]
  timeout: string
  unique: string
  /** The DHCP interface takes the place of the local address, and is only in
   * the Config Tree. */
  isSet: { preSharedSecret: boolean; dhcpInterface: boolean }
}

type ConnectionFields = Omit<Connection, 'name' | 'x509' | 'users'>

export const blankConnection = (): Connection => ({
  name: '',
  description: '',
  disabled: false,
  localAddress: '',
  ikeGroup: '',
  espGroup: '',
  serverMode: '',
  preSharedSecret: undefined,
  x509: blankX509(),
  clientMode: '',
  eapId: '',
  users: [],
  pools: [],
  timeout: '',
  unique: '',
  isSet: { preSharedSecret: false, dhcpInterface: false },
})

const CONNECTION_PATHS: FieldPaths<ConnectionFields> = {
  description: ['description'],
  disabled: ['disable'],
  localAddress: ['local-address'],
  ikeGroup: ['ike-group'],
  espGroup: ['esp-group'],
  serverMode: ['authentication', 'server-mode'],
  preSharedSecret: ['authentication', 'pre-shared-secret'],
  clientMode: ['authentication', 'client-mode'],
  eapId: ['authentication', 'eap-id'],
  pools: ['pool'],
  timeout: ['timeout'],
  unique: ['unique'],
}

export function parseConnections(vpn: unknown): Connection[] {
  return entriesOf(child(remoteAccessNode(vpn), 'connection')).map(([name, node]) => {
    const authentication = child(node, 'authentication')
    return {
      ...readFields<ConnectionFields>(node, blankConnection(), CONNECTION_PATHS),
      name,
      x509: parseX509(child(authentication, 'x509')),
      users: parseVpnUsers(authentication),
      isSet: {
        preSharedSecret: child(authentication, 'pre-shared-secret') !== undefined,
        dhcpInterface: child(node, 'dhcp-interface') !== undefined,
      },
    }
  })
}

export const usesSecret = ({ serverMode }: Connection) => serverMode === 'pre-shared-secret'

/** The CA of the clients is in the same place as that of the router. */
export const usesX509 = (connection: Connection) =>
  !usesSecret(connection) || ['x509', 'eap-tls'].includes(connection.clientMode)

export function connectionToOps(before: Connection | undefined, after: Connection): ConfigOp[] {
  const old = before ?? blankConnection()
  const authentication = connectionPath(after.name.trim(), 'authentication')
  const x509 = [...authentication, 'x509']
  const hadX509 = old.x509.certificate !== '' || old.x509.caCertificates.length > 0

  /** Keys go with their mode, or they would stay behind unseen. */
  function secretChange(): Secret {
    if (usesSecret(after)) return after.preSharedSecret
    return usesSecret(old) && old.isSet.preSharedSecret ? null : undefined
  }
  function x509Ops(): ConfigOp[] {
    if (usesX509(after)) return x509ToOps(x509, old.x509, after.x509)
    return usesX509(old) && hadX509 ? [{ op: 'delete', path: x509 }] : []
  }

  return [
    ...entryOps<Omit<Connection, 'x509' | 'users'>, 'name'>({
      path: remoteAccessPath('connection'),
      id: 'name',
      before: before ? [before] : [],
      after: [{ ...after, preSharedSecret: secretChange() }],
      blank: blankConnection(),
      fields: CONNECTION_PATHS,
    }),
    ...x509Ops(),
    ...vpnUsersToOps([...authentication, ...USERS_NODE], old.users, after.users),
  ]
}

// --- address pools ----------------------------------------------------------------

export interface RemoteAccessPool {
  name: string
  prefix: string
  rangeStart: string
  rangeStop: string
  nameServers: string[]
}

type PoolFields = Omit<RemoteAccessPool, 'name'>

export const blankRemoteAccessPool = (): RemoteAccessPool => ({
  name: '',
  prefix: '',
  rangeStart: '',
  rangeStop: '',
  nameServers: [],
})

const POOL_PATHS: FieldPaths<PoolFields> = {
  prefix: ['prefix'],
  rangeStart: ['range', 'start'],
  rangeStop: ['range', 'stop'],
  nameServers: ['name-server'],
}

export function parseRemoteAccessPools(vpn: unknown): RemoteAccessPool[] {
  return entriesOf(child(remoteAccessNode(vpn), 'pool')).map(([name, node]) => ({
    ...readFields<PoolFields>(node, blankRemoteAccessPool(), POOL_PATHS),
    name,
  }))
}

export function remoteAccessPoolToOps(before: RemoteAccessPool | undefined, after: RemoteAccessPool): ConfigOp[] {
  return entryOps({
    path: remoteAccessPath('pool'),
    id: 'name',
    before: before ? [before] : [],
    after: [after],
    blank: blankRemoteAccessPool(),
    fields: POOL_PATHS,
    nodes: [['range']],
  })
}

// --- settings for all connections ---------------------------------------------------

export interface RemoteAccessRadius {
  sourceAddress: string
  timeout: string
  nasIdentifier: string
}

const RADIUS_PATHS: FieldPaths<RemoteAccessRadius> = {
  sourceAddress: ['source-address'],
  timeout: ['timeout'],
  nasIdentifier: ['nas-identifier'],
}

export function parseRemoteAccessRadius(vpn: unknown): RemoteAccessRadius {
  const blank = { sourceAddress: '', timeout: '', nasIdentifier: '' }
  return readFields(child(remoteAccessNode(vpn), 'radius'), blank, RADIUS_PATHS)
}

export function remoteAccessRadiusToOps(before: RemoteAccessRadius, after: RemoteAccessRadius): ConfigOp[] {
  return fieldOps(remoteAccessPath('radius'), before, after, RADIUS_PATHS)
}

/** The DHCP server for the addresses of clients, which is only in the Config
 * Tree. */
export const parseHasDhcpServer = (vpn: unknown) => ({
  hasDhcpServer: child(child(remoteAccessNode(vpn), 'dhcp'), 'server') !== undefined,
})

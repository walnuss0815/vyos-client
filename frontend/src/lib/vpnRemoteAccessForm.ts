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

/** For the dialog that asks before a connection is disabled or deleted, and in its form. */
export const CONNECTION_WARNING =
  "Its users are disconnected and can't connect again. If you reach this app through this VPN, you lose access."

export interface Connection {
  name: string
  description: string
  disabled: boolean
  localAddress: string
  /** Its address takes the place of the local address. */
  dhcpInterface: string
  ikeGroup: string
  espGroup: string
  /** x509 if empty. */
  serverMode: string
  localId: string
  alwaysSendCertificate: boolean
  preSharedSecret: Secret
  x509: X509Values
  /** eap-mschapv2 if empty. */
  clientMode: string
  eapId: string
  users: VpnUser[]
  pools: string[]
  timeout: string
  unique: string
  localPrefixes: string[]
  localPort: string
  vtiInterface: string
  replayWindow: string
  childless: string
  ppkId: string
  ppkRequired: boolean
  isSet: { preSharedSecret: boolean }
}

type ConnectionFields = Omit<Connection, 'name' | 'x509' | 'users'>

export const blankConnection = (): Connection => ({
  name: '',
  description: '',
  disabled: false,
  localAddress: '',
  dhcpInterface: '',
  ikeGroup: '',
  espGroup: '',
  serverMode: '',
  localId: '',
  alwaysSendCertificate: false,
  preSharedSecret: undefined,
  x509: blankX509(),
  clientMode: '',
  eapId: '',
  users: [],
  pools: [],
  timeout: '',
  unique: '',
  localPrefixes: [],
  localPort: '',
  vtiInterface: '',
  replayWindow: '',
  childless: '',
  ppkId: '',
  ppkRequired: false,
  isSet: { preSharedSecret: false },
})

const CONNECTION_PATHS: FieldPaths<ConnectionFields> = {
  description: ['description'],
  disabled: ['disable'],
  localAddress: ['local-address'],
  dhcpInterface: ['dhcp-interface'],
  ikeGroup: ['ike-group'],
  espGroup: ['esp-group'],
  serverMode: ['authentication', 'server-mode'],
  localId: ['authentication', 'local-id'],
  alwaysSendCertificate: ['authentication', 'always-send-cert'],
  preSharedSecret: ['authentication', 'pre-shared-secret'],
  clientMode: ['authentication', 'client-mode'],
  eapId: ['authentication', 'eap-id'],
  pools: ['pool'],
  timeout: ['timeout'],
  unique: ['unique'],
  localPrefixes: ['local', 'prefix'],
  localPort: ['local', 'port'],
  vtiInterface: ['bind'],
  replayWindow: ['replay-window'],
  childless: ['childless'],
  ppkId: ['authentication', 'ppk', 'id'],
  ppkRequired: ['authentication', 'ppk', 'required'],
}

export function parseConnections(vpn: unknown): Connection[] {
  return entriesOf(child(remoteAccessNode(vpn), 'connection')).map(([name, node]) => {
    const authentication = child(node, 'authentication')
    return {
      ...readFields<ConnectionFields>(node, blankConnection(), CONNECTION_PATHS),
      name,
      x509: parseX509(child(authentication, 'x509')),
      users: parseVpnUsers(authentication),
      isSet: { preSharedSecret: child(authentication, 'pre-shared-secret') !== undefined },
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
      // VyOS treats an empty one as if it was in use.
      nodes: [['authentication', 'ppk']],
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
  excluded: string[]
}

type PoolFields = Omit<RemoteAccessPool, 'name'>

export const blankRemoteAccessPool = (): RemoteAccessPool => ({
  name: '',
  prefix: '',
  rangeStart: '',
  rangeStop: '',
  nameServers: [],
  excluded: [],
})

const POOL_PATHS: FieldPaths<PoolFields> = {
  prefix: ['prefix'],
  rangeStart: ['range', 'start'],
  rangeStop: ['range', 'stop'],
  nameServers: ['name-server'],
  excluded: ['exclude'],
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
  timeout: string
  nasIdentifier: string
}

const RADIUS_PATHS: FieldPaths<RemoteAccessRadius> = {
  timeout: ['timeout'],
  nasIdentifier: ['nas-identifier'],
}

export function parseRemoteAccessRadius(vpn: unknown): RemoteAccessRadius {
  const blank = { timeout: '', nasIdentifier: '' }
  return readFields(child(remoteAccessNode(vpn), 'radius'), blank, RADIUS_PATHS)
}

export function remoteAccessRadiusToOps(before: RemoteAccessRadius, after: RemoteAccessRadius): ConfigOp[] {
  return fieldOps(remoteAccessPath('radius'), before, after, RADIUS_PATHS)
}

/** The DHCP server that gives clients their addresses. */
export interface RemoteAccessDhcp {
  server: string
  interface: string
}

const DHCP_PATHS: FieldPaths<RemoteAccessDhcp> = { server: ['server'], interface: ['interface'] }

export const parseRemoteAccessDhcp = (vpn: unknown): RemoteAccessDhcp =>
  readFields(child(remoteAccessNode(vpn), 'dhcp'), { server: '', interface: '' }, DHCP_PATHS)

export const remoteAccessDhcpToOps = (before: RemoteAccessDhcp, after: RemoteAccessDhcp): ConfigOp[] =>
  fieldOps(remoteAccessPath('dhcp'), before, after, DHCP_PATHS)

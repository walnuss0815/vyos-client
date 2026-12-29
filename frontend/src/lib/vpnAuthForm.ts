import { entryOps, fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, entriesOf } from './configTree'
import type { ConfigOp } from './vyosApi'

// What several VPN servers have in common. `isSet` tells which secrets have a
// value: the forms never contain it.

const has = (node: unknown, key: string) => child(node, key) !== undefined

// --- certificates -----------------------------------------------------------

export interface X509Values {
  certificate: string
  /** Of the certificate's private key. */
  passphrase: Secret
  caCertificates: string[]
  isSet: { passphrase: boolean }
}

export const blankX509 = (): X509Values => ({
  certificate: '',
  passphrase: undefined,
  caCertificates: [],
  isSet: { passphrase: false },
})

const X509_PATHS: FieldPaths<X509Values> = {
  certificate: ['certificate'],
  passphrase: ['passphrase'],
  caCertificates: ['ca-certificate'],
}

export function parseX509(node: unknown): X509Values {
  return { ...readFields(node, blankX509(), X509_PATHS), isSet: { passphrase: has(node, 'passphrase') } }
}

export const x509ToOps = (path: string[], before: X509Values, after: X509Values) =>
  fieldOps(path, before, after, X509_PATHS)

// --- users --------------------------------------------------------------------

export interface VpnUser {
  name: string
  disabled: boolean
  password: Secret
  /** Only L2TP, PPTP and SSTP. */
  staticIp: string
  uploadLimit: string
  downloadLimit: string
  /** Only OpenConnect. */
  otpKey: Secret
  otpLength: string
  otpInterval: string
  otpType: string
  isSet: { password: boolean; otpKey: boolean }
}

export const blankVpnUser = (): VpnUser => ({
  name: '',
  disabled: false,
  password: undefined,
  staticIp: '',
  uploadLimit: '',
  downloadLimit: '',
  otpKey: undefined,
  otpLength: '',
  otpInterval: '',
  otpType: '',
  isSet: { password: false, otpKey: false },
})

type UserFields = Omit<VpnUser, 'name'>

const USER_PATHS: FieldPaths<UserFields> = {
  disabled: ['disable'],
  password: ['password'],
  staticIp: ['static-ip'],
  uploadLimit: ['rate-limit', 'upload'],
  downloadLimit: ['rate-limit', 'download'],
  otpKey: ['otp', 'key'],
  otpLength: ['otp', 'otp-length'],
  otpInterval: ['otp', 'interval'],
  otpType: ['otp', 'token-type'],
}

/** Where the users are below the `authentication` of a server. */
export const USERS_NODE = ['local-users', 'username']

export function parseVpnUsers(authentication: unknown): VpnUser[] {
  return entriesOf(USERS_NODE.reduce(child, authentication)).map(([name, node]) => ({
    ...readFields<UserFields>(node, blankVpnUser(), USER_PATHS),
    name,
    isSet: { password: has(node, 'password'), otpKey: has(child(node, 'otp'), 'key') },
  }))
}

export function vpnUsersToOps(path: string[], before: VpnUser[], after: VpnUser[]): ConfigOp[] {
  return entryOps({
    path,
    id: 'name',
    before,
    after,
    blank: blankVpnUser(),
    fields: USER_PATHS,
    nodes: [['rate-limit']],
  })
}

// --- RADIUS servers ---------------------------------------------------------

export interface RadiusServer {
  /** The address. */
  name: string
  disabled: boolean
  key: Secret
  port: string
  noAccounting: boolean
  /** Only L2TP, PPTP and SSTP. */
  accountingPort: string
  priority: string
  failTime: string
  backup: boolean
  isSet: { key: boolean }
}

export const blankRadiusServer = (): RadiusServer => ({
  name: '',
  disabled: false,
  key: undefined,
  port: '',
  noAccounting: false,
  accountingPort: '',
  priority: '',
  failTime: '',
  backup: false,
  isSet: { key: false },
})

type RadiusFields = Omit<RadiusServer, 'name'>

const RADIUS_PATHS: FieldPaths<RadiusFields> = {
  disabled: ['disable'],
  key: ['key'],
  port: ['port'],
  noAccounting: ['disable-accounting'],
  accountingPort: ['acct-port'],
  priority: ['priority'],
  failTime: ['fail-time'],
  backup: ['backup'],
}

/** `radius` is the node with the servers. */
export function parseRadiusServers(radius: unknown): RadiusServer[] {
  return entriesOf(child(radius, 'server')).map(([name, node]) => ({
    ...readFields<RadiusFields>(node, blankRadiusServer(), RADIUS_PATHS),
    name,
    isSet: { key: has(node, 'key') },
  }))
}

export function radiusServersToOps(path: string[], before: RadiusServer[], after: RadiusServer[]): ConfigOp[] {
  return entryOps({ path, id: 'name', before, after, blank: blankRadiusServer(), fields: RADIUS_PATHS })
}

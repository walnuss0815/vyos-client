import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child } from './configTree'
import {
  blankRadiusServer,
  blankVpnUser,
  blankX509,
  parseX509,
  radiusServersToOps,
  USERS_NODE,
  vpnUsersToOps,
  x509ToOps,
  type RadiusServer,
  type VpnUser,
  type X509Values,
} from './vpnAuthForm'
import type { ConfigOp } from './vyosApi'

export const openconnectPath = (...rest: string[]) => ['vpn', 'openconnect', ...rest]

// --- settings -------------------------------------------------------------------

export interface OpenconnectSettings {
  /** VyOS accepts only one of local, RADIUS and certificate, see signIn. */
  localMode: string
  radius: boolean
  certificateLogin: boolean
  certificateField: string
  radiusTimeout: string
  radiusSourceAddress: string
  radiusGroupconfig: boolean
  radiusAccounting: boolean
  groups: string[]
  /** Files on the router with settings for single users or groups. */
  filesFor: string
  filesDirectory: string
  filesDefault: string
  filesDisabled: boolean
  listenAddress: string
  tcpPort: string
  udpPort: string
  tlsVersion: string
  securityHeaders: boolean
  subnet: string
  ipv6Prefix: string
  ipv6Mask: string
  routes: string[]
  nameServers: string[]
  splitDns: string[]
  tunnelAllDns: string
  scriptConnect: string
  scriptDisconnect: string
  ssl: X509Values
}

export interface Openconnect extends OpenconnectSettings {
  enabled: boolean
}

type SettingsFields = Omit<OpenconnectSettings, 'ssl'>

export const blankOpenconnectSettings = (): OpenconnectSettings => ({
  localMode: '',
  radius: false,
  certificateLogin: false,
  certificateField: '',
  radiusTimeout: '',
  radiusSourceAddress: '',
  radiusGroupconfig: false,
  radiusAccounting: false,
  groups: [],
  filesFor: '',
  filesDirectory: '',
  filesDefault: '',
  filesDisabled: false,
  listenAddress: '',
  tcpPort: '',
  udpPort: '',
  tlsVersion: '',
  securityHeaders: false,
  subnet: '',
  ipv6Prefix: '',
  ipv6Mask: '',
  routes: [],
  nameServers: [],
  splitDns: [],
  tunnelAllDns: '',
  scriptConnect: '',
  scriptDisconnect: '',
  ssl: blankX509(),
})

const PATHS: FieldPaths<SettingsFields> = {
  localMode: ['authentication', 'mode', 'local'],
  radius: ['authentication', 'mode', 'radius'],
  certificateLogin: ['authentication', 'mode', 'certificate'],
  certificateField: ['authentication', 'mode', 'certificate', 'user-identifier-field'],
  radiusTimeout: ['authentication', 'radius', 'timeout'],
  radiusSourceAddress: ['authentication', 'radius', 'source-address'],
  radiusGroupconfig: ['authentication', 'radius', 'groupconfig'],
  radiusAccounting: ['accounting', 'mode', 'radius'],
  groups: ['authentication', 'group'],
  filesFor: ['authentication', 'identity-based-config', 'mode'],
  filesDirectory: ['authentication', 'identity-based-config', 'directory'],
  filesDefault: ['authentication', 'identity-based-config', 'default-config'],
  filesDisabled: ['authentication', 'identity-based-config', 'disable'],
  listenAddress: ['listen-address'],
  tcpPort: ['listen-ports', 'tcp'],
  udpPort: ['listen-ports', 'udp'],
  tlsVersion: ['tls-version-min'],
  securityHeaders: ['http-security-headers'],
  subnet: ['network-settings', 'client-ip-settings', 'subnet'],
  ipv6Prefix: ['network-settings', 'client-ipv6-pool', 'prefix'],
  ipv6Mask: ['network-settings', 'client-ipv6-pool', 'mask'],
  routes: ['network-settings', 'push-route'],
  nameServers: ['network-settings', 'name-server'],
  splitDns: ['network-settings', 'split-dns'],
  tunnelAllDns: ['network-settings', 'tunnel-all-dns'],
  scriptConnect: ['script', 'connect'],
  scriptDisconnect: ['script', 'disconnect'],
}

export function parseOpenconnect(vpn: unknown): Openconnect {
  const node = child(vpn, 'openconnect')
  return {
    ...readFields<SettingsFields>(node, blankOpenconnectSettings(), PATHS),
    ssl: parseX509(child(node, 'ssl')),
    enabled: node !== undefined,
  }
}

export function openconnectSettingsToOps(before: OpenconnectSettings, after: OpenconnectSettings): ConfigOp[] {
  const ops = fieldOps<SettingsFields>(openconnectPath(), before, after, PATHS, [
    ['authentication', 'mode', 'certificate'],
    ['accounting', 'mode'],
    ['authentication', 'identity-based-config'],
  ])
  // VyOS wants a value for this switch, and takes any.
  const groupconfig = ops.find(({ op, path }) => op === 'set' && path.at(-1) === 'groupconfig')
  if (groupconfig) groupconfig.value = 'yes'
  return [...ops, ...x509ToOps(openconnectPath('ssl'), before.ssl, after.ssl)]
}

// --- how clients sign in ----------------------------------------------------------

export const SIGN_IN_MODES = ['password', 'otp', 'password-otp', 'radius', 'certificate']

type SignInFields = Pick<OpenconnectSettings, 'localMode' | 'radius' | 'certificateLogin' | 'certificateField'>

export function signInOf({ localMode, radius, certificateLogin }: SignInFields): string {
  if (localMode) return localMode
  if (radius) return 'radius'
  return certificateLogin ? 'certificate' : ''
}

/** The values of all fields that belong to a mode. */
export function signInFields(mode: string): SignInFields {
  const isLocal = !['radius', 'certificate'].includes(mode)
  return {
    localMode: isLocal ? mode : '',
    radius: mode === 'radius',
    certificateLogin: mode === 'certificate',
    certificateField: mode === 'certificate' ? 'cn' : '',
  }
}

// --- switching it on ----------------------------------------------------------------

export interface OpenconnectStart {
  settings: OpenconnectSettings
  user: VpnUser
  radiusServer: RadiusServer
}

export const blankOpenconnectStart = (): OpenconnectStart => ({
  settings: { ...blankOpenconnectSettings(), ...signInFields('password') },
  user: blankVpnUser(),
  radiusServer: blankRadiusServer(),
})

export function openconnectStartToOps({ settings, user, radiusServer }: OpenconnectStart): ConfigOp[] {
  return [
    ...openconnectSettingsToOps(blankOpenconnectSettings(), settings),
    ...(settings.localMode ? vpnUsersToOps(openconnectPath('authentication', ...USERS_NODE), [], [user]) : []),
    ...(settings.radius
      ? radiusServersToOps(openconnectPath('authentication', 'radius', 'server'), [], [radiusServer])
      : []),
  ]
}

interface OpenconnectParts {
  settings: OpenconnectSettings
  users: VpnUser[]
  radiusServers: RadiusServer[]
  accountingServers: RadiusServer[]
}

/** Why VyOS will reject the server as it will be after the commit. */
export function openconnectProblems({ settings, users, radiusServers, accountingServers }: OpenconnectParts): string[] {
  const { localMode, radius, radiusAccounting } = settings
  const without = (secret: 'password' | 'otpKey') =>
    users.filter((user) => !user.isSet[secret]).map((user) => user.name)
  const problems: string[] = []

  if (localMode && users.length === 0) problems.push('Add a user, or choose another way to sign in.')
  if (localMode.includes('otp') && without('otpKey').length > 0) {
    problems.push(`Users without a one-time code key: ${without('otpKey').join(', ')}.`)
  }
  if (localMode.includes('password') && without('password').length > 0) {
    problems.push(`Users without a password: ${without('password').join(', ')}.`)
  }
  if (radius && radiusServers.length === 0) problems.push('Add a RADIUS server, or choose another way to sign in.')
  if (radiusAccounting && accountingServers.length === 0) {
    problems.push('Add an accounting server, or switch off RADIUS accounting.')
  }
  return problems
}

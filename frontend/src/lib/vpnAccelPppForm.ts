import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child, entriesOf } from './configTree'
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

// L2TP, PPTP and SSTP run on the same daemon, accel-ppp, and have nearly the
// same options. The few that only one of them has stay empty for the others.

export type AccelPppKind = 'l2tp' | 'pptp' | 'sstp'

/** Only SSTP has no `remote-access` node. For VyOS, the others are on with it. */
export const accelPppPath = (kind: AccelPppKind, ...rest: string[]) => [
  'vpn',
  kind,
  ...(kind === 'sstp' ? [] : ['remote-access']),
  ...rest,
]

/** The node at accelPppPath. */
export const accelPppNode = (vpn: unknown, kind: AccelPppKind) => accelPppPath(kind).slice(1).reduce(child, vpn)

// --- settings -------------------------------------------------------------------

export interface AccelPppSettings {
  description: string
  gatewayAddress: string
  defaultPool: string
  defaultIpv6Pool: string
  nameServers: string[]
  winsServers: string[]
  authMode: string
  /** All if empty. */
  protocols: string[]
  radiusInterval: string
  radiusTimeout: string
  radiusNasIdentifier: string
  radiusNasAddress: string
  radiusSourceAddress: string
  radiusTries: string
  radiusReportTimeout: string
  radiusReportJitter: string
  radiusPortId: boolean
  radiusSigns: boolean
  radiusNeedsSignature: boolean
  /** Speed limits that the RADIUS server sends. */
  radiusLimits: boolean
  radiusLimitAttribute: string
  radiusLimitVendor: string
  radiusLimitFactor: string
  /** Where this router listens for changes from the RADIUS server. */
  changeAddress: string
  changePort: string
  changeKey: Secret
  mtu: string
  maxSessions: string
  threadCount: string
  logLevel: string
  fwmark: string
  snmp: boolean
  minMtu: string
  mru: string
  mppe: string
  echoInterval: string
  echoFailure: string
  echoTimeout: string
  ipv4: string
  ipv6: string
  noCcp: boolean
  interfaceCache: string
  ipv6Id: string
  ipv6PeerId: string
  ipv6PeerSecret: Secret
  ipv6AcceptPeerId: boolean
  connectionLimit: string
  limitBurst: string
  limitTimeout: string
  scriptPreUp: string
  scriptUp: string
  scriptDown: string
  scriptChange: string
  /** L2TP and PPTP. */
  outsideAddress: string
  /** L2TP. */
  lnsHostName: string
  lnsSecret: Secret
  /** L2TP: how IPsec protects it, not at all if the mode is empty. */
  ipsec: L2tpIpsec
  /** SSTP. */
  certificate: string
  caCertificate: string
  port: string
  hostName: string
  isSet: { lnsSecret: boolean; changeKey: boolean; ipv6PeerSecret: boolean }
}

export interface L2tpIpsec {
  mode: string
  secret: Secret
  x509: X509Values
  ikeGroup: string
  espGroup: string
  /** Without a group. */
  ikeLifetime: string
  espLifetime: string
  isSet: { secret: boolean }
}

export interface AccelPpp extends AccelPppSettings {
  enabled: boolean
}

type SettingsFields = Omit<AccelPppSettings, 'ipsec'>
type IpsecFields = Omit<L2tpIpsec, 'x509'>

export const blankAccelPppSettings = (): AccelPppSettings => ({
  description: '',
  gatewayAddress: '',
  defaultPool: '',
  defaultIpv6Pool: '',
  nameServers: [],
  winsServers: [],
  authMode: '',
  protocols: [],
  radiusInterval: '',
  radiusTimeout: '',
  radiusNasIdentifier: '',
  radiusNasAddress: '',
  radiusSourceAddress: '',
  radiusTries: '',
  radiusReportTimeout: '',
  radiusReportJitter: '',
  radiusPortId: false,
  radiusSigns: false,
  radiusNeedsSignature: false,
  radiusLimits: false,
  radiusLimitAttribute: '',
  radiusLimitVendor: '',
  radiusLimitFactor: '',
  changeAddress: '',
  changePort: '',
  changeKey: undefined,
  mtu: '',
  maxSessions: '',
  threadCount: '',
  logLevel: '',
  fwmark: '',
  snmp: false,
  minMtu: '',
  mru: '',
  mppe: '',
  echoInterval: '',
  echoFailure: '',
  echoTimeout: '',
  ipv4: '',
  ipv6: '',
  noCcp: false,
  interfaceCache: '',
  ipv6Id: '',
  ipv6PeerId: '',
  ipv6PeerSecret: undefined,
  ipv6AcceptPeerId: false,
  connectionLimit: '',
  limitBurst: '',
  limitTimeout: '',
  scriptPreUp: '',
  scriptUp: '',
  scriptDown: '',
  scriptChange: '',
  outsideAddress: '',
  lnsHostName: '',
  lnsSecret: undefined,
  ipsec: {
    mode: '',
    secret: undefined,
    x509: blankX509(),
    ikeGroup: '',
    espGroup: '',
    ikeLifetime: '',
    espLifetime: '',
    isSet: { secret: false },
  },
  certificate: '',
  caCertificate: '',
  port: '',
  hostName: '',
  isSet: { lnsSecret: false, changeKey: false, ipv6PeerSecret: false },
})

const SETTINGS_PATHS: FieldPaths<SettingsFields> = {
  description: ['description'],
  gatewayAddress: ['gateway-address'],
  defaultPool: ['default-pool'],
  defaultIpv6Pool: ['default-ipv6-pool'],
  nameServers: ['name-server'],
  winsServers: ['wins-server'],
  authMode: ['authentication', 'mode'],
  protocols: ['authentication', 'protocols'],
  radiusInterval: ['authentication', 'radius', 'accounting-interim-interval'],
  radiusTimeout: ['authentication', 'radius', 'timeout'],
  radiusNasIdentifier: ['authentication', 'radius', 'nas-identifier'],
  radiusNasAddress: ['authentication', 'radius', 'nas-ip-address'],
  radiusSourceAddress: ['authentication', 'radius', 'source-address'],
  radiusTries: ['authentication', 'radius', 'max-try'],
  radiusReportTimeout: ['authentication', 'radius', 'acct-timeout'],
  radiusReportJitter: ['authentication', 'radius', 'acct-interim-jitter'],
  radiusPortId: ['authentication', 'radius', 'preallocate-vif'],
  radiusSigns: ['authentication', 'radius', 'message-authenticator', 'include-access-request'],
  radiusNeedsSignature: ['authentication', 'radius', 'message-authenticator', 'require-access-response'],
  radiusLimits: ['authentication', 'radius', 'rate-limit', 'enable'],
  radiusLimitAttribute: ['authentication', 'radius', 'rate-limit', 'attribute'],
  radiusLimitVendor: ['authentication', 'radius', 'rate-limit', 'vendor'],
  radiusLimitFactor: ['authentication', 'radius', 'rate-limit', 'multiplier'],
  changeAddress: ['authentication', 'radius', 'dynamic-author', 'server'],
  changePort: ['authentication', 'radius', 'dynamic-author', 'port'],
  changeKey: ['authentication', 'radius', 'dynamic-author', 'key'],
  mtu: ['mtu'],
  maxSessions: ['max-concurrent-sessions'],
  threadCount: ['thread-count'],
  logLevel: ['log', 'level'],
  fwmark: ['shaper', 'fwmark'],
  snmp: ['snmp', 'master-agent'],
  minMtu: ['ppp-options', 'min-mtu'],
  mru: ['ppp-options', 'mru'],
  mppe: ['ppp-options', 'mppe'],
  echoInterval: ['ppp-options', 'lcp-echo-interval'],
  echoFailure: ['ppp-options', 'lcp-echo-failure'],
  echoTimeout: ['ppp-options', 'lcp-echo-timeout'],
  ipv4: ['ppp-options', 'ipv4'],
  ipv6: ['ppp-options', 'ipv6'],
  noCcp: ['ppp-options', 'disable-ccp'],
  interfaceCache: ['ppp-options', 'interface-cache'],
  ipv6Id: ['ppp-options', 'ipv6-interface-id'],
  ipv6PeerId: ['ppp-options', 'ipv6-peer-interface-id'],
  ipv6PeerSecret: ['ppp-options', 'ipv6-peer-interface-id-secret'],
  ipv6AcceptPeerId: ['ppp-options', 'ipv6-accept-peer-interface-id'],
  connectionLimit: ['limits', 'connection-limit'],
  limitBurst: ['limits', 'burst'],
  limitTimeout: ['limits', 'timeout'],
  scriptPreUp: ['extended-scripts', 'on-pre-up'],
  scriptUp: ['extended-scripts', 'on-up'],
  scriptDown: ['extended-scripts', 'on-down'],
  scriptChange: ['extended-scripts', 'on-change'],
  outsideAddress: ['outside-address'],
  lnsHostName: ['lns', 'host-name'],
  lnsSecret: ['lns', 'shared-secret'],
  certificate: ['ssl', 'certificate'],
  caCertificate: ['ssl', 'ca-certificate'],
  port: ['port'],
  hostName: ['host-name'],
}

const IPSEC_PATHS: FieldPaths<IpsecFields> = {
  mode: ['authentication', 'mode'],
  secret: ['authentication', 'pre-shared-secret'],
  ikeGroup: ['ike-group'],
  espGroup: ['esp-group'],
  ikeLifetime: ['ike-lifetime'],
  espLifetime: ['lifetime'],
}

export function parseAccelPpp(vpn: unknown, kind: AccelPppKind): AccelPpp {
  const node = accelPppNode(vpn, kind)
  const ipsec = child(node, 'ipsec-settings')
  const blank = blankAccelPppSettings()
  const isSet = (key: 'lnsSecret' | 'changeKey' | 'ipv6PeerSecret') =>
    SETTINGS_PATHS[key].reduce(child, node) !== undefined
  return {
    ...readFields<SettingsFields>(node, blank, SETTINGS_PATHS),
    ipsec: {
      ...readFields<IpsecFields>(ipsec, blank.ipsec, IPSEC_PATHS),
      x509: parseX509(child(child(ipsec, 'authentication'), 'x509')),
      isSet: { secret: child(child(ipsec, 'authentication'), 'pre-shared-secret') !== undefined },
    },
    isSet: {
      lnsSecret: isSet('lnsSecret'),
      changeKey: isSet('changeKey'),
      ipv6PeerSecret: isSet('ipv6PeerSecret'),
    },
    enabled: node !== undefined,
  }
}

function l2tpIpsecOps(before: L2tpIpsec, after: L2tpIpsec): ConfigOp[] {
  const path = accelPppPath('l2tp', 'ipsec-settings')
  // VyOS rejects what is left without a mode.
  if (!after.mode) return before.mode ? [{ op: 'delete', path }] : []
  // Keys go with their mode, or they would stay behind unseen.
  const dropsSecret = after.mode !== before.mode && after.mode !== 'pre-shared-secret' && before.isSet.secret
  const x509 = [...path, 'authentication', 'x509']
  return [
    ...fieldOps<IpsecFields>(path, before, dropsSecret ? { ...after, secret: null } : after, IPSEC_PATHS),
    ...(after.mode === 'x509' ? x509ToOps(x509, before.x509, after.x509) : []),
    ...(after.mode !== 'x509' && before.mode === 'x509' ? [{ op: 'delete', path: x509 } satisfies ConfigOp] : []),
  ]
}

export function accelPppSettingsToOps(
  kind: AccelPppKind,
  before: AccelPppSettings,
  after: AccelPppSettings,
): ConfigOp[] {
  return [
    ...fieldOps<SettingsFields>(accelPppPath(kind), before, after, SETTINGS_PATHS, [
      ['limits'],
      ['extended-scripts'],
    ]),
    ...l2tpIpsecOps(before.ipsec, after.ipsec),
  ]
}

// --- IPv4 pools -------------------------------------------------------------------

export interface ClientPool {
  name: string
  ranges: string[]
  /** Where to continue when this one is used up. */
  nextPool: string
}

type ClientPoolFields = Omit<ClientPool, 'name'>

export const blankClientPool = (): ClientPool => ({ name: '', ranges: [], nextPool: '' })

const POOL_PATHS: FieldPaths<ClientPoolFields> = { ranges: ['range'], nextPool: ['next-pool'] }

export const clientPoolPath = (kind: AccelPppKind, name: string) => accelPppPath(kind, 'client-ip-pool', name)

export function parseClientPools(vpn: unknown, kind: AccelPppKind): ClientPool[] {
  return entriesOf(child(accelPppNode(vpn, kind), 'client-ip-pool')).map(([name, node]) => ({
    ...readFields<ClientPoolFields>(node, blankClientPool(), POOL_PATHS),
    name,
  }))
}

export function clientPoolToOps(kind: AccelPppKind, before: ClientPool | undefined, after: ClientPool): ConfigOp[] {
  return entryOps({
    path: accelPppPath(kind, 'client-ip-pool'),
    id: 'name',
    before: before ? [before] : [],
    after: [after],
    blank: blankClientPool(),
    fields: POOL_PATHS,
  })
}

// --- IPv6 pools -------------------------------------------------------------------

interface Ipv6PoolPrefix {
  prefix: string
  /** The prefix length that each client gets. */
  mask: string
}

interface Ipv6PoolDelegate {
  prefix: string
  /** The length of the network that each client gets for its own devices. */
  length: string
}

export interface Ipv6ClientPool {
  name: string
  prefixes: Ipv6PoolPrefix[]
  delegates: Ipv6PoolDelegate[]
}

const DELEGATE = { id: 'prefix' as const, blank: { length: '' }, fields: { length: ['delegation-prefix'] } }

export const ipv6ClientPoolPath = (kind: AccelPppKind, name: string) => accelPppPath(kind, 'client-ipv6-pool', name)

export function parseIpv6ClientPools(vpn: unknown, kind: AccelPppKind): Ipv6ClientPool[] {
  return entriesOf(child(accelPppNode(vpn, kind), 'client-ipv6-pool')).map(([name, node]) => ({
    name,
    prefixes: entriesOf(child(node, 'prefix')).map(([prefix, options]) => ({
      ...readFields(options, { mask: '' }, { mask: ['mask'] }),
      prefix,
    })),
    delegates: readEntries<Ipv6PoolDelegate, 'prefix'>(child(node, 'delegate'), DELEGATE),
  }))
}

export function ipv6ClientPoolToOps(
  kind: AccelPppKind,
  before: Ipv6ClientPool | undefined,
  after: Ipv6ClientPool,
): ConfigOp[] {
  const path = ipv6ClientPoolPath(kind, after.name.trim())
  return [
    ...(before ? [] : [{ op: 'set', path } satisfies ConfigOp]),
    ...entryOps({
      path: [...path, 'prefix'],
      id: 'prefix',
      before: before?.prefixes ?? [],
      after: after.prefixes,
      blank: { mask: '' },
      fields: { mask: ['mask'] },
    }),
    ...entryOps<Ipv6PoolDelegate, 'prefix'>({
      ...DELEGATE,
      path: [...path, 'delegate'],
      before: before?.delegates ?? [],
      after: after.delegates,
    }),
  ]
}

// --- switching it on ----------------------------------------------------------------

export interface AccelPppStart {
  settings: AccelPppSettings
  user: VpnUser
  radiusServer: RadiusServer
  pool: ClientPool
}

export function blankAccelPppStart(kind: AccelPppKind): AccelPppStart {
  const settings = blankAccelPppSettings()
  // L2TP has no encryption of its own.
  if (kind === 'l2tp') settings.ipsec.mode = 'pre-shared-secret'
  return {
    settings,
    user: blankVpnUser(),
    radiusServer: blankRadiusServer(),
    pool: { ...blankClientPool(), name: 'clients' },
  }
}

/** VyOS doesn't accept a server without the first user or RADIUS server, and
 * mostly not without a pool. */
export function accelPppStartToOps(kind: AccelPppKind, { settings, user, radiusServer, pool }: AccelPppStart) {
  const hasPool = pool.ranges.length > 0
  const authentication = accelPppPath(kind, 'authentication')
  return [
    ...accelPppSettingsToOps(kind, blankAccelPppSettings(), {
      ...settings,
      defaultPool: hasPool ? pool.name.trim() : '',
    }),
    ...(settings.authMode === '' ? vpnUsersToOps([...authentication, ...USERS_NODE], [], [user]) : []),
    ...(settings.authMode === 'radius'
      ? radiusServersToOps([...authentication, 'radius', 'server'], [], [radiusServer])
      : []),
    ...(hasPool ? clientPoolToOps(kind, undefined, pool) : []),
  ]
}

interface AccelPppParts {
  settings: AccelPppSettings
  users: VpnUser[]
  radiusServers: RadiusServer[]
  pools: ClientPool[]
  ipv6Pools: Ipv6ClientPool[]
}

/** Why VyOS will reject the server as it will be after the commit. */
export function accelPppProblems({ settings, users, radiusServers, pools, ipv6Pools }: AccelPppParts): string[] {
  const { authMode, defaultPool, ipsec } = settings
  const isMissing = (pool: string) => pool !== '' && !pools.some(({ name }) => name === pool)
  const problems: string[] = []

  if (['', 'local'].includes(authMode) && users.length === 0) {
    problems.push('Add a user, or choose another authentication.')
  }
  if (authMode === 'radius' && radiusServers.length === 0) {
    problems.push('Add a RADIUS server, or choose another authentication.')
  }
  if (authMode !== 'radius' && pools.length + ipv6Pools.length === 0) {
    problems.push('Add a pool with addresses for the clients.')
  }
  if (ipsec.mode === 'x509' && !(ipsec.x509.certificate && ipsec.x509.caCertificates.length > 0)) {
    problems.push('Choose a certificate and a CA for IPsec.')
  }
  if (isMissing(defaultPool)) problems.push(`The default pool ${defaultPool} doesn't exist.`)
  for (const { name, nextPool } of pools) {
    if (isMissing(nextPool)) problems.push(`Pool ${name} continues with ${nextPool}, which doesn't exist.`)
  }
  return problems
}

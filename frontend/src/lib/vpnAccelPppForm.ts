import { entryOps, fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, entriesOf } from './configTree'
import {
  blankRadiusServer,
  blankVpnUser,
  radiusServersToOps,
  USERS_NODE,
  vpnUsersToOps,
  type RadiusServer,
  type VpnUser,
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
  isSet: { lnsSecret: boolean }
}

export interface L2tpIpsec {
  mode: string
  secret: Secret
  ikeLifetime: string
  espLifetime: string
  isSet: { secret: boolean }
}

export interface AccelPpp extends AccelPppSettings {
  enabled: boolean
}

type SettingsFields = Omit<AccelPppSettings, 'ipsec'>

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
  ipsec: { mode: '', secret: undefined, ikeLifetime: '', espLifetime: '', isSet: { secret: false } },
  certificate: '',
  caCertificate: '',
  port: '',
  hostName: '',
  isSet: { lnsSecret: false },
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

const IPSEC_PATHS: FieldPaths<L2tpIpsec> = {
  mode: ['authentication', 'mode'],
  secret: ['authentication', 'pre-shared-secret'],
  ikeLifetime: ['ike-lifetime'],
  espLifetime: ['lifetime'],
}

export function parseAccelPpp(vpn: unknown, kind: AccelPppKind): AccelPpp {
  const node = accelPppNode(vpn, kind)
  const ipsec = child(node, 'ipsec-settings')
  const blank = blankAccelPppSettings()
  return {
    ...readFields<SettingsFields>(node, blank, SETTINGS_PATHS),
    ipsec: {
      ...readFields(ipsec, blank.ipsec, IPSEC_PATHS),
      isSet: { secret: child(child(ipsec, 'authentication'), 'pre-shared-secret') !== undefined },
    },
    isSet: { lnsSecret: child(child(node, 'lns'), 'shared-secret') !== undefined },
    enabled: node !== undefined,
  }
}

function l2tpIpsecOps(before: L2tpIpsec, after: L2tpIpsec): ConfigOp[] {
  const path = accelPppPath('l2tp', 'ipsec-settings')
  // VyOS rejects what is left without a mode.
  if (!after.mode) return before.mode ? [{ op: 'delete', path }] : []
  const dropsSecret = after.mode !== before.mode && after.mode !== 'pre-shared-secret' && before.isSet.secret
  return fieldOps(path, before, dropsSecret ? { ...after, secret: null } : after, IPSEC_PATHS)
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

export interface Ipv6PoolPrefix {
  prefix: string
  /** The prefix length that each client gets. */
  mask: string
}

export interface Ipv6ClientPool {
  name: string
  prefixes: Ipv6PoolPrefix[]
}

export const ipv6ClientPoolPath = (kind: AccelPppKind, name: string) => accelPppPath(kind, 'client-ipv6-pool', name)

export function parseIpv6ClientPools(vpn: unknown, kind: AccelPppKind): Ipv6ClientPool[] {
  return entriesOf(child(accelPppNode(vpn, kind), 'client-ipv6-pool')).map(([name, node]) => ({
    name,
    prefixes: entriesOf(child(node, 'prefix')).map(([prefix, options]) => ({
      ...readFields(options, { mask: '' }, { mask: ['mask'] }),
      prefix,
    })),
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
  const { authMode, defaultPool } = settings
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
  if (isMissing(defaultPool)) problems.push(`The default pool ${defaultPool} doesn't exist.`)
  for (const { name, nextPool } of pools) {
    if (isMissing(nextPool)) problems.push(`Pool ${name} continues with ${nextPool}, which doesn't exist.`)
  }
  return problems
}

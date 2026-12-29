import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { asArray, child, childEntries } from './configTree'
import { domainError, ipAddressError, numberError, onePerFamilyError, prefixError } from './fieldChecks'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'
import { interfacePath } from './interfaceParse'
import { ipv4ToInt } from './ipv4'
import type { ConfigOp } from './vyosApi'

export const openvpnPath = (name: string, ...rest: string[]) => [...interfacePath('openvpn', name), ...rest]

export const OPENVPN_MODES: Record<string, { label: string; use: string }> = {
  server: {
    label: 'Server',
    use: 'Phones, laptops and other routers connect to this router, each with a certificate of its own.',
  },
  client: {
    label: 'Client',
    use: 'This router connects to an OpenVPN server, such as that of a VPN provider or a company.',
  },
  'site-to-site': {
    label: 'Site-to-site',
    use: 'Connects this router with exactly one other router, as equals.',
  },
}

/** What a client gets routed through the tunnel. */
export interface PushRoute {
  network: string
  metric: string
}

export interface OpenvpnValues extends InterfaceOptions {
  mode: string
  protocol: string
  localHost: string
  localPort: string
  remoteHosts: string[]
  remotePort: string
  ipVersion: string
  deviceType: string

  /** The two ends in the tunnel, only for site-to-site. */
  localAddresses: string[]
  /** Of the IPv4 one. */
  subnetMask: string
  remoteAddresses: string[]

  certificate: string
  cas: string[]
  fingerprints: string[]
  role: string
  sharedSecret: string
  cryptKey: string
  authKey: string
  dhParams: string
  tlsMinVersion: string
  username: Secret
  password: Secret

  dataCiphers: string[]
  fallbackCipher: string
  cipher: string
  hash: string

  subnets: string[]
  topology: string
  redirectAll: boolean
  /** Any text, VyOS only looks whether there is one. */
  redirectLocal: string
  pushRoutes: PushRoute[]
  nameServers: string[]
  domainName: string
  maxClients: string
  onlyConfigured: boolean
  poolStart: string
  poolStop: string
  poolMask: string
  poolDisabled: boolean
  ipv6PoolBase: string
  ipv6PoolDisabled: boolean
  bridgeStart: string
  bridgeStop: string
  bridgeMask: string
  bridgeGateway: string
  bridgeDisabled: boolean
  totp: boolean
  totpChallenge: string
  totpDigits: string
  totpStep: string
  totpDrift: string
  totpSlop: string

  keepaliveInterval: string
  keepaliveFailures: string
  persistent: boolean
  compression: boolean
  offload: boolean
  rawOptions: string[]

  isSet: { username: boolean; password: boolean }
}

export const blankOpenvpn: OpenvpnValues = {
  ...blankInterfaceOptions,
  mode: '',
  protocol: '',
  localHost: '',
  localPort: '',
  remoteHosts: [],
  remotePort: '',
  ipVersion: '',
  deviceType: '',
  localAddresses: [],
  subnetMask: '',
  remoteAddresses: [],
  certificate: '',
  cas: [],
  fingerprints: [],
  role: '',
  sharedSecret: '',
  cryptKey: '',
  authKey: '',
  dhParams: '',
  tlsMinVersion: '',
  username: undefined,
  password: undefined,
  dataCiphers: [],
  fallbackCipher: '',
  cipher: '',
  hash: '',
  subnets: [],
  topology: '',
  redirectAll: false,
  redirectLocal: '',
  pushRoutes: [],
  nameServers: [],
  domainName: '',
  maxClients: '',
  onlyConfigured: false,
  poolStart: '',
  poolStop: '',
  poolMask: '',
  poolDisabled: false,
  ipv6PoolBase: '',
  ipv6PoolDisabled: false,
  bridgeStart: '',
  bridgeStop: '',
  bridgeMask: '',
  bridgeGateway: '',
  bridgeDisabled: false,
  totp: false,
  totpChallenge: '',
  totpDigits: '',
  totpStep: '',
  totpDrift: '',
  totpSlop: '',
  keepaliveInterval: '',
  keepaliveFailures: '',
  persistent: false,
  compression: false,
  offload: false,
  rawOptions: [],
  isSet: { username: false, password: false },
}

/** Without what has ops of its own. */
type OwnFields = Omit<OpenvpnValues, keyof InterfaceOptions | 'localAddresses' | 'subnetMask' | 'pushRoutes' | 'isSet'>

const PATHS: FieldPaths<OwnFields> = {
  mode: ['mode'],
  protocol: ['protocol'],
  localHost: ['local-host'],
  localPort: ['local-port'],
  remoteHosts: ['remote-host'],
  remotePort: ['remote-port'],
  ipVersion: ['ip-version'],
  deviceType: ['device-type'],
  remoteAddresses: ['remote-address'],
  certificate: ['tls', 'certificate'],
  cas: ['tls', 'ca-certificate'],
  fingerprints: ['tls', 'peer-fingerprint'],
  role: ['tls', 'role'],
  sharedSecret: ['shared-secret-key'],
  cryptKey: ['tls', 'crypt-key'],
  authKey: ['tls', 'auth-key'],
  dhParams: ['tls', 'dh-params'],
  tlsMinVersion: ['tls', 'tls-version-min'],
  username: ['authentication', 'username'],
  password: ['authentication', 'password'],
  dataCiphers: ['encryption', 'data-ciphers'],
  fallbackCipher: ['encryption', 'data-ciphers-fallback'],
  cipher: ['encryption', 'cipher'],
  hash: ['hash'],
  subnets: ['server', 'subnet'],
  topology: ['server', 'topology'],
  redirectAll: ['replace-default-route'],
  redirectLocal: ['replace-default-route', 'local'],
  nameServers: ['server', 'name-server'],
  domainName: ['server', 'domain-name'],
  maxClients: ['server', 'max-connections'],
  onlyConfigured: ['server', 'reject-unconfigured-clients'],
  poolStart: ['server', 'client-ip-pool', 'start'],
  poolStop: ['server', 'client-ip-pool', 'stop'],
  poolMask: ['server', 'client-ip-pool', 'subnet-mask'],
  poolDisabled: ['server', 'client-ip-pool', 'disable'],
  ipv6PoolBase: ['server', 'client-ipv6-pool', 'base'],
  ipv6PoolDisabled: ['server', 'client-ipv6-pool', 'disable'],
  bridgeStart: ['server', 'bridge', 'start'],
  bridgeStop: ['server', 'bridge', 'stop'],
  bridgeMask: ['server', 'bridge', 'subnet-mask'],
  bridgeGateway: ['server', 'bridge', 'gateway'],
  bridgeDisabled: ['server', 'bridge', 'disable'],
  totp: ['server', 'mfa', 'totp'],
  totpChallenge: ['server', 'mfa', 'totp', 'challenge'],
  totpDigits: ['server', 'mfa', 'totp', 'digits'],
  totpStep: ['server', 'mfa', 'totp', 'step'],
  totpDrift: ['server', 'mfa', 'totp', 'drift'],
  totpSlop: ['server', 'mfa', 'totp', 'slop'],
  keepaliveInterval: ['keep-alive', 'interval'],
  keepaliveFailures: ['keep-alive', 'failure-count'],
  persistent: ['persistent-tunnel'],
  compression: ['use-lzo-compression'],
  offload: ['offload', 'dco'],
  rawOptions: ['openvpn-option'],
}

/** They mean something, or are rejected, while they are empty. */
const NODES = [
  ['tls'],
  ['authentication'],
  ['encryption'],
  ['replace-default-route'],
  ['server', 'client-ip-pool'],
  ['server', 'client-ipv6-pool'],
  ['server', 'bridge'],
  ['server', 'mfa'],
]

const PUSH_ROUTE = { id: 'network' as const, blank: { metric: '' }, fields: { metric: ['metric'] } }
const LOCAL_ADDRESS = { id: 'address' as const, blank: { mask: '' }, fields: { mask: ['subnet-mask'] } }

const isIpv6 = (address: string) => address.includes(':')

const localEntries = ({ localAddresses, subnetMask }: OpenvpnValues) =>
  localAddresses.map((address) => ({ address, mask: isIpv6(address) ? '' : subnetMask }))

function parse(node: unknown): OpenvpnValues {
  const local = readEntries<{ address: string; mask: string }, 'address'>(child(node, 'local-address'), LOCAL_ADDRESS)
  const login = child(node, 'authentication')
  return {
    ...blankOpenvpn,
    ...readFields<OwnFields>(node, blankOpenvpn, PATHS),
    ...parseInterfaceOptions(node),
    localAddresses: local.map(({ address }) => address),
    subnetMask: local.find(({ address }) => !isIpv6(address))?.mask ?? '',
    pushRoutes: readEntries<PushRoute, 'network'>(child(child(node, 'server'), 'push-route'), PUSH_ROUTE),
    isSet: { username: child(login, 'username') !== undefined, password: child(login, 'password') !== undefined },
  }
}

function toOps(path: string[], old: OpenvpnValues | undefined, after: OpenvpnValues): ConfigOp[] {
  const before = old ?? blankOpenvpn
  const isBelow = (node: string) => (op: ConfigOp) => op.path[path.length] === node
  let ops = [
    ...fieldOps<OwnFields>(path, before, after, PATHS, NODES),
    ...entryOps({
      path: [...path, 'local-address'],
      before: localEntries(before),
      after: localEntries(after),
      ...LOCAL_ADDRESS,
    }),
    ...entryOps<PushRoute, 'network'>({
      path: [...path, 'server', 'push-route'],
      before: before.pushRoutes,
      after: after.pushRoutes,
      ...PUSH_ROUTE,
    }),
    ...interfaceOptionOps(path, before, after),
  ]
  const removeAll = (node: string) => {
    ops = [...ops.filter((op) => !isBelow(node)(op)), { op: 'delete', path: [...path, node] }]
  }
  // OpenVPN would still ask for the login if the node stayed.
  if (ops.some(isBelow('authentication')) && !hasLogin(after)) removeAll('authentication')
  // Also the clients, which only a server has.
  if (before.mode === 'server' && after.mode !== 'server') removeAll('server')
  return withNode(path, old, ops)
}

export const openvpnFormat: InterfaceFormat<OpenvpnValues> = { blank: blankOpenvpn, parse, toOps }

const willBeSet = (value: Secret, isSet: boolean) => (value === undefined ? isSet : !!value)
const hasLogin = ({ username, password, isSet }: OpenvpnValues) =>
  willBeSet(username, isSet.username) || willBeSet(password, isSet.password)

// --- what each mode can have ---------------------------------------------------

type OwnOption = Exclude<keyof OpenvpnValues, keyof InterfaceOptions | 'isSet'>

const SERVER = ['server']
const SITE = ['site-to-site']

/** The modes that use an option, for those that not all do. The others reject
 * or ignore it, or OpenVPN doesn't start with it. */
const MODES_WITH: Partial<Record<OwnOption, string[]>> = {
  localHost: ['server', 'site-to-site'],
  localPort: ['server', 'site-to-site'],
  remoteHosts: ['client', 'site-to-site'],
  remotePort: ['client', 'site-to-site'],
  localAddresses: SITE,
  subnetMask: SITE,
  remoteAddresses: SITE,
  role: SITE,
  sharedSecret: SITE,
  dhParams: ['server', 'site-to-site'],
  username: ['client'],
  password: ['client'],
  dataCiphers: ['server', 'client'],
  fallbackCipher: SITE,
  cipher: SITE,
  subnets: SERVER,
  topology: SERVER,
  redirectAll: SERVER,
  redirectLocal: SERVER,
  pushRoutes: SERVER,
  nameServers: SERVER,
  domainName: SERVER,
  maxClients: SERVER,
  onlyConfigured: SERVER,
  poolStart: SERVER,
  poolStop: SERVER,
  poolMask: SERVER,
  poolDisabled: SERVER,
  ipv6PoolBase: SERVER,
  ipv6PoolDisabled: SERVER,
  bridgeStart: SERVER,
  bridgeStop: SERVER,
  bridgeMask: SERVER,
  bridgeGateway: SERVER,
  bridgeDisabled: SERVER,
  totp: SERVER,
  totpChallenge: SERVER,
  totpDigits: SERVER,
  totpStep: SERVER,
  totpDrift: SERVER,
  totpSlop: SERVER,
}

const PROTOCOLS: Record<string, string[]> = {
  server: ['udp', 'tcp-passive'],
  client: ['udp', 'tcp-active'],
  'site-to-site': ['udp', 'tcp-passive', 'tcp-active'],
}
export const protocolsOf = (mode: string) => PROTOCOLS[mode] ?? []

function hasValue(values: OpenvpnValues, option: OwnOption): boolean {
  if (option === 'username' || option === 'password') return willBeSet(values[option], values.isSet[option])
  const value = values[option]
  return Array.isArray(value) ? value.length > 0 : !!value
}

/** Whether to show the field of an option. One that the mode doesn't have stays
 * visible while it has a value, so that it can be removed. */
export const showsOption = (values: OpenvpnValues, option: OwnOption): boolean =>
  !!values.mode && (MODES_WITH[option]?.includes(values.mode) !== false || hasValue(values, option))

/** Another mode, without what only the old one has. */
export function withMode(values: OpenvpnValues, mode: string): OpenvpnValues {
  const dropped = Object.entries(MODES_WITH).filter(([, modes]) => !modes.includes(mode))
  return {
    ...values,
    ...Object.fromEntries(dropped.map(([option]) => [option, blankOpenvpn[option as OwnOption]])),
    // undefined would leave them as they are.
    ...(mode !== 'client' && {
      username: values.isSet.username ? null : undefined,
      password: values.isSet.password ? null : undefined,
    }),
    mode,
    protocol: protocolsOf(mode).includes(values.protocol) ? values.protocol : '',
    ipVersion: mode !== 'server' && values.ipVersion === 'dual-stack' ? '' : values.ipVersion,
    // Current versions insist on one.
    fallbackCipher: mode === 'site-to-site' ? values.fallbackCipher || 'aes256gcm' : '',
  }
}

/** Whether a site-to-site tunnel has a shared secret instead of certificates.
 * `cipher` is only possible with one. */
export const usesSharedSecret = ({ sharedSecret, cipher }: OpenvpnValues) => !!sharedSecret || !!cipher

/** Another way to prove who the two sides are, without the settings of the old
 * one: VyOS rejects both together. */
export function withSharedSecret(values: OpenvpnValues, on: boolean): OpenvpnValues {
  if (!on) return { ...values, sharedSecret: '', cipher: '', fallbackCipher: 'aes256gcm' }
  const { certificate, cas, fingerprints, role, cryptKey, authKey, dhParams, tlsMinVersion } = blankOpenvpn
  return {
    ...values,
    ...{ certificate, cas, fingerprints, role, cryptKey, authKey, dhParams, tlsMinVersion },
    fallbackCipher: '',
    cipher: 'aes256',
    hash: values.hash || 'sha256',
    offload: false,
  }
}

// --- checks ----------------------------------------------------------------------

export const OPENVPN_PORT = '1194'

export const DATA_CIPHERS = [
  'aes256gcm',
  'aes128gcm',
  'aes192gcm',
  'chacha20poly1305',
  'aes256',
  'aes192',
  'aes128',
  '3des',
  'none',
]
const AEAD_CIPHERS = DATA_CIPHERS.slice(0, 4)
export const STATIC_KEY_CIPHERS = ['aes256', 'aes192', 'aes128', '3des', 'none']

type Errors = Partial<Record<OwnOption, string>>

export interface OpenvpnContext {
  /** VyOS accepts it without addresses then. */
  inBridge: boolean
  /** The other OpenVPN interfaces. */
  others: (OpenvpnValues & { name: string })[]
  /** Certificates whose key has a passphrase. */
  protectedCertificates: string[]
}

/** What an interface still needs before VyOS accepts it. */
export function missingFields(values: OpenvpnValues, { inBridge }: OpenvpnContext): Errors {
  const { mode, protocol, remoteHosts, subnets, localAddresses, remoteAddresses, isSet } = values
  if (!mode) return { mode: 'Choose a mode.' }
  const isSite = mode === 'site-to-site'
  const isSecret = isSite && usesSharedSecret(values)
  const isTap = values.deviceType === 'tap'
  const missing = (isMissing: boolean, text: string) => (isMissing ? text : undefined)
  const pki = 'Add one under PKI first if there is none.'
  const hasBridge = [values.bridgeStart, values.bridgeStop, values.bridgeMask, values.bridgeGateway].some(Boolean)
  const bridge = (value: string) => missing(hasBridge && !value.trim(), 'Enter all four, or OpenVPN does not start.')
  const pool = (value: string) =>
    missing(!value.trim() && !!(values.poolStart || values.poolStop || values.poolMask || values.poolDisabled), 'Enter an address.')

  return {
    remoteHosts: missing(
      (mode === 'client' || protocol === 'tcp-active') && remoteHosts.length === 0,
      'Enter the address or name of the other side.',
    ),
    subnets: missing(mode === 'server' && subnets.length === 0 && !inBridge, 'Enter a network.'),
    localAddresses: missing(
      isSite && localAddresses.length === 0 && (!inBridge || remoteAddresses.length > 0),
      'Enter an address.',
    ),
    remoteAddresses: missing(isSite && !isTap && remoteAddresses.length === 0, 'Enter the address of the other side.'),
    subnetMask: missing(isSite && isTap && localAddresses.some((a) => !isIpv6(a)) && !values.subnetMask.trim(), 'Enter a mask.'),
    certificate: missing(mode !== 'client' && !isSecret && !values.certificate, `Choose a certificate. ${pki}`),
    cas: isSite
      ? missing(!isSecret && values.cas.length + values.fingerprints.length === 0, 'Choose a CA, or enter a fingerprint below.')
      : missing(values.cas.length === 0, `Choose the CA of the other side. ${pki}`),
    role: missing(isSite && !isSecret && !values.role, 'Choose a role.'),
    sharedSecret: missing(isSecret && !values.sharedSecret, `Choose a key. ${pki}`),
    cipher: missing(isSecret && !values.cipher && !values.fallbackCipher, 'Choose a cipher.'),
    username: missing(
      willBeSet(values.password, isSet.password) && !willBeSet(values.username, isSet.username),
      'Enter the user name too, or remove the password.',
    ),
    password: missing(
      willBeSet(values.username, isSet.username) && !willBeSet(values.password, isSet.password),
      'Enter the password too, or remove the user name.',
    ),
    bridgeStart: bridge(values.bridgeStart),
    bridgeStop: bridge(values.bridgeStop),
    bridgeMask: bridge(values.bridgeMask),
    bridgeGateway: bridge(values.bridgeGateway),
    poolStart: pool(values.poolStart),
    poolStop: pool(values.poolStop),
  }
}

/** What is wrong with the values. */
export function openvpnErrors(values: OpenvpnValues, { others, protectedCertificates }: OpenvpnContext): Errors {
  const { mode, protocol, ipVersion, localHost, localPort, remoteHosts, role, subnets, topology } = values
  const isServer = mode === 'server'
  const family = ipVersion === 'ipv4' ? 'IPv4' : ipVersion === 'ipv6' ? 'IPv6' : undefined
  const isTap = values.deviceType === 'tap'
  const when = (isWrong: unknown, text: string) => (isWrong ? text : undefined)
  const number = (value: string, from = 1, to = 65535) => numberError(value, from, to)
  const samePort = !values.disabled && others.find((other) => usesSamePort(values, other))

  return {
    protocol:
      when(role === 'active' && protocol === 'tcp-passive', 'Not possible with the active role.') ??
      when(role === 'passive' && protocol === 'tcp-active', 'Not possible with the passive role.'),
    ipVersion: when(ipVersion === 'dual-stack' && localHost.trim(), 'Only possible without a local address.'),
    localHost: ipAddressError(localHost, family),
    localPort:
      number(localPort) ??
      when(localPort.trim() && protocol === 'tcp-active', 'Not possible if this router connects with TCP. Remove it.') ??
      when(samePort, `${samePort && samePort.name} already uses this port.`),
    remoteHosts: when(
      family && remoteHosts.some((host) => !ipAddressError(host) && ipAddressError(host, family)),
      `Only ${family} is allowed under "IP version".`,
    ),
    remotePort: number(values.remotePort),
    localAddresses: onePerFamilyError(values.localAddresses) ?? pairError(values.localAddresses, values.remoteAddresses),
    subnetMask: ipAddressError(values.subnetMask, 'IPv4'),
    remoteAddresses:
      onePerFamilyError(values.remoteAddresses) ??
      when(values.remoteAddresses.some((address) => values.localAddresses.includes(address)), 'Both ends need different addresses.') ??
      when(values.remoteAddresses.some((address) => remoteHosts.includes(address)), 'This is the address outside of the tunnel.'),
    certificate: when(
      protectedCertificates.includes(values.certificate),
      "Its private key has a passphrase, which OpenVPN can't use. Choose another one.",
    ),
    fallbackCipher: when(
      values.sharedSecret && AEAD_CIPHERS.includes(values.fallbackCipher),
      'Not possible with a shared secret.',
    ),
    dhParams: when(role === 'active' && values.dhParams, 'Not possible with the active role. Remove it.'),
    authKey: when(values.authKey && values.cryptKey, 'Only one of the two keys is possible.'),
    subnets: onePerFamilyError(subnets) ?? when(
      subnets.some((subnet) => !isIpv6(subnet) && Number(subnet.split('/')[1]) > (isTap ? 30 : 29)),
      `Too small, use at most /${isTap ? 30 : 29}.`,
    ),
    topology: when(values.offload && topology && topology !== 'subnet', 'Not possible with the offload.'),
    maxClients: number(values.maxClients, 1, 4096),
    poolStart: ipAddressError(values.poolStart, 'IPv4'),
    poolStop:
      ipAddressError(values.poolStop, 'IPv4') ??
      rangeError(values.poolStart, values.poolStop) ??
      when(values.poolStop.trim() && subnets.some(isIpv6), "Not possible together with an IPv6 network for the clients."),
    poolMask: ipAddressError(values.poolMask, 'IPv4'),
    bridgeStart:
      ipAddressError(values.bridgeStart, 'IPv4') ??
      when(isServer && !isTap && values.bridgeStart.trim(), 'Needs the device type "Ethernet (tap)".'),
    bridgeStop: ipAddressError(values.bridgeStop, 'IPv4') ?? rangeError(values.bridgeStart, values.bridgeStop),
    bridgeMask: ipAddressError(values.bridgeMask, 'IPv4'),
    bridgeGateway: ipAddressError(values.bridgeGateway, 'IPv4'),
    totpDigits: number(values.totpDigits),
    totpStep: number(values.totpStep),
    totpDrift: number(values.totpDrift),
    totpSlop: number(values.totpSlop),
    keepaliveInterval: number(values.keepaliveInterval, 0, 600),
    keepaliveFailures: number(values.keepaliveFailures, 0, 1000) ?? keepaliveError(values),
    compression: when(values.offload && values.compression, 'Not possible with the offload.'),
    offload:
      when(values.offload && isTap, 'Not possible with the device type "Ethernet (tap)".') ??
      when(values.offload && values.sharedSecret, 'Not possible with a shared secret.') ??
      when(
        values.offload && [...values.dataCiphers, values.fallbackCipher].some((c) => c && !AEAD_CIPHERS.includes(c)),
        `Only possible with the ciphers ${AEAD_CIPHERS.join(', ')}.`,
      ),
  }
}

/** The transport and port that others connect to, such as "UDP port 1194".
 * Nothing if this router only connects itself. */
export function listensOn({ mode, protocol, localPort }: OpenvpnValues): string | undefined {
  if (mode === 'client' || protocol === 'tcp-active') return
  return `${protocol === 'tcp-passive' ? 'TCP' : 'UDP'} port ${localPort.trim() || OPENVPN_PORT}`
}

function usesSamePort(values: OpenvpnValues, other: OpenvpnValues): boolean {
  const port = listensOn(values)
  const hosts = [values.localHost.trim(), other.localHost]
  return !!port && port === listensOn(other) && !other.disabled && (hosts.includes('') || hosts[0] === hosts[1])
}

function pairError(local: string[], remote: string[]): string | undefined {
  if (local.length === 0 || remote.length === 0) return
  for (const [family, isFamily] of [['IPv4', (a: string) => !isIpv6(a)], ['IPv6', isIpv6]] as const) {
    if (local.some(isFamily) !== remote.some(isFamily)) return `Both ends need an ${family} address, or none.`
  }
}

function rangeError(start: string, stop: string): string | undefined {
  const [from, to] = [ipv4ToInt(start.trim()), ipv4ToInt(stop.trim())]
  if (from === undefined || to === undefined) return
  if (from > to) return 'Enter an address after the first one.'
  if (to - from >= 65536) return 'Too large, at most 65536 addresses.'
}

function keepaliveError({ mode, keepaliveInterval, keepaliveFailures }: OpenvpnValues): string | undefined {
  const interval = Number(keepaliveInterval.trim() || '10')
  const failures = Number(keepaliveFailures.trim() || '60')
  if (interval === 0) return
  if (mode === 'server' && failures < 2) return 'A server needs at least 2.'
  const most = mode === 'server' ? 43200 : 86400
  if (mode !== 'client' && interval * failures > most) return `Interval × failures can be at most ${most} seconds.`
}

/** An address or a host name. */
export function hostError(input: string): string | undefined {
  return ipAddressError(input) ? domainError(input) : undefined
}

export const networkPrefixError = (input: string) => prefixError(input, isIpv6(input))

export function fingerprintError(input: string): string | undefined {
  if (!/^([\da-f]{2}:){31}[\da-f]{2}$/i.test(input.trim())) return 'Enter 32 pairs of digits with colons, like 8B:5F:…'
}

/** VyOS needs a larger MTU then. */
export const hasIpv6Inside = ({ subnets, localAddresses }: OpenvpnValues) => [...subnets, ...localAddresses].some(isIpv6)

/** Whether the interface is a port of a bridge. */
export const isInBridge = (name: string, interfaces: unknown) =>
  childEntries(interfaces, 'bridge').some(([, bridge]) =>
    childEntries(child(bridge, 'member'), 'interface').some(([member]) => member === name),
  )

/** Whether the server can send routes, up to all traffic of this router. */
export function acceptsRoutes({ mode, disabled, rawOptions }: OpenvpnValues): boolean {
  return mode === 'client' && !disabled && !rawOptions.some((option) => /^(--)?route-(nopull|noexec)\b/.test(option))
}

// --- clients of a server -----------------------------------------------------------

/** The settings for a single client. */
export interface OpenvpnClient {
  /** The common name of its certificate. */
  name: string
  disabled: boolean
  /** At most one, but a list for VyOS. */
  addresses: string[]
  /** The networks behind the client. */
  subnets: string[]
  /** What this client reaches through the tunnel besides the others. */
  pushRoutes: string[]
}

const BLANK_OPTIONS = { disabled: false, addresses: [], subnets: [], pushRoutes: [] }
export const blankOpenvpnClient: OpenvpnClient = { name: '', ...BLANK_OPTIONS }

const CLIENT = {
  id: 'name' as const,
  blank: BLANK_OPTIONS,
  fields: { disabled: ['disable'], addresses: ['ip'], subnets: ['subnet'], pushRoutes: ['push-route'] },
}

export const openvpnClientPath = (server: string, name: string) => openvpnPath(server, 'server', 'client', name)

export type ServerClient = OpenvpnClient & { server: string }

/** The clients with settings of their own, of all servers. */
export const parseOpenvpnClients = (interfaces: unknown): ServerClient[] =>
  childEntries(interfaces, 'openvpn').flatMap(([server, node]) =>
    readEntries<OpenvpnClient, 'name'>(child(child(node, 'server'), 'client'), CLIENT).map((client) => ({
      ...client,
      server,
    })),
  )

export const openvpnClientOps = (server: string, before: OpenvpnClient | undefined, after: OpenvpnClient): ConfigOp[] =>
  entryOps<OpenvpnClient, 'name'>({
    path: openvpnPath(server, 'server', 'client'),
    before: before ? [before] : [],
    after: [after],
    ...CLIENT,
  })

/** What is wrong with the name of a client. It becomes the name of a file. */
export function clientNameError(name: string): string | undefined {
  if (/['"/]/.test(name)) return "Can't contain quotes or slashes."
}

/** What VyOS accepts for a client, but doesn't set up right. */
export const hasIpv6 = ({ addresses, subnets, pushRoutes }: OpenvpnClient) =>
  [addresses, subnets, pushRoutes].some((list) => asArray(list).some(isIpv6))

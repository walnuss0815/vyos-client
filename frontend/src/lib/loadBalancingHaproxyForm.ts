import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { keptEntries } from './formFields'
import type { ConfigOp } from './vyosApi'

export const haproxyPath = (...rest: string[]) => ['load-balancing', 'haproxy', ...rest]
export const haproxyServicePath = (name: string) => haproxyPath('service', name)
export const haproxyBackendPath = (name: string) => haproxyPath('backend', name)

/** The name of a service or a backend. */
export function haproxyNameError(name: string): string | undefined {
  if (!/^[-\w]+$/.test(name)) return 'Use only letters, digits, - and _.'
}

export function haproxyPathError(path: string): string | undefined {
  if (!/^\/[\w\-./]+$/.test(path)) return 'Enter a path like /images with letters, digits, dots, - and _.'
}

export function haproxyUriError(input: string): string | undefined {
  const uri = input.trim()
  if (uri && !/^\/[^?#\s]*(\?[^#\s]*)?$/.test(uri)) return 'Enter a path like /health.'
}

export function mimeTypeError(type: string): string | undefined {
  if (!/^\w+\/[-+.\w]+$/.test(type)) return 'Enter a type like text/html.'
}

// --- lists of services and backends --------------------------------------------

export interface HaproxyLog {
  facility: string
  level: string
}

export interface HaproxyHeader {
  name: string
  value: string
}

export interface HaproxyRule {
  number: string
  domains: string[]
  wildcard: boolean
  sslMatch: string
  pathBegin: string[]
  pathEnd: string[]
  pathExact: string[]
  redirect: string
  /** The backend that a service's rule chooses, or the server that a
   * backend's rule chooses. */
  target: string
}

interface HaproxyListener {
  address: string
  acceptProxy: boolean
}

export interface HaproxyServer {
  name: string
  address: string
  port: string
  backup: boolean
  /** Its node alone already switches it on. */
  check: boolean
  checkPort: string
  sendProxy: boolean
  sendProxyV2: boolean
}

const LOGS = { id: 'facility' as const, blank: { level: '' }, fields: { level: ['level'] } }
const HEADERS = { id: 'name' as const, blank: { value: '' }, fields: { value: ['value'] } }
const LISTENERS = {
  id: 'address' as const,
  blank: { acceptProxy: false },
  fields: { acceptProxy: ['accept-proxy'] },
}
const SERVERS = {
  id: 'name' as const,
  blank: {
    address: '',
    port: '',
    backup: false,
    check: false,
    checkPort: '',
    sendProxy: false,
    sendProxyV2: false,
  },
  fields: {
    address: ['address'],
    port: ['port'],
    backup: ['backup'],
    check: ['check'],
    checkPort: ['check', 'port'],
    sendProxy: ['send-proxy'],
    sendProxyV2: ['send-proxy-v2'],
  },
  nodes: [['check']],
}
const rulesTo = (target: 'backend' | 'server') => ({
  id: 'number' as const,
  blank: {
    domains: [] as string[],
    wildcard: false,
    sslMatch: '',
    pathBegin: [] as string[],
    pathEnd: [] as string[],
    pathExact: [] as string[],
    redirect: '',
    target: '',
  },
  fields: {
    domains: ['domain-name'],
    wildcard: ['wildcard-domain'],
    sslMatch: ['ssl'],
    pathBegin: ['url-path', 'begin'],
    pathEnd: ['url-path', 'end'],
    pathExact: ['url-path', 'exact'],
    redirect: ['set', 'redirect-location'],
    target: ['set', target],
  },
})

export const newHaproxyListener = (): HaproxyListener => ({ address: '', ...LISTENERS.blank })
export const newHaproxyServer = (): HaproxyServer => ({ name: '', ...SERVERS.blank })
export const newHaproxyRule = (number: string): HaproxyRule => ({ number, ...rulesTo('backend').blank })

interface CommonLists {
  logs: HaproxyLog[]
  headers: HaproxyHeader[]
  rules: HaproxyRule[]
}

const readLogs = (node: unknown) =>
  readEntries<HaproxyLog, 'facility'>(child(child(node, 'logging'), 'facility'), LOGS)

const readCommonLists = (node: unknown, target: 'backend' | 'server'): CommonLists => ({
  logs: readLogs(node),
  headers: readEntries<HaproxyHeader, 'name'>(child(node, 'http-response-headers'), HEADERS),
  rules: readEntries<HaproxyRule, 'number'>(child(node, 'rule'), rulesTo(target)),
})

function logOps(path: string[], before: HaproxyLog[], after: HaproxyLog[]): ConfigOp[] {
  // VyOS fails with an empty logging node.
  if (before.length > 0 && after.length === 0) return [{ op: 'delete', path: [...path, 'logging'] }]
  return entryOps<HaproxyLog, 'facility'>({ ...LOGS, path: [...path, 'logging', 'facility'], before, after })
}

const commonListOps = (path: string[], target: 'backend' | 'server', before: CommonLists, after: CommonLists) => [
  ...logOps(path, before.logs, after.logs),
  ...entryOps<HaproxyHeader, 'name'>({
    ...HEADERS,
    path: [...path, 'http-response-headers'],
    before: before.headers,
    after: after.headers,
  }),
  ...entryOps<HaproxyRule, 'number'>({
    ...rulesTo(target),
    path: [...path, 'rule'],
    before: before.rules,
    after: after.rules,
  }),
]

/** Such as "a.example.com, /images* → images". */
export function describeHaproxyRule(rule: HaproxyRule): string {
  const matches = [
    ...rule.domains.map((domain) => (rule.wildcard ? `*.${domain}` : domain)),
    ...rule.pathBegin.map((path) => `${path}*`),
    ...rule.pathEnd.map((path) => `*${path}`),
    ...rule.pathExact,
  ]
  const results = [rule.target, rule.redirect && `redirect to ${rule.redirect}`].filter(Boolean)
  return `${matches.join(', ') || 'nothing'} → ${results.join(', ') || 'default'}`
}

// --- services --------------------------------------------------------------------

export interface HaproxyService extends CommonLists {
  name: string
  description: string
  mode: string
  port: string
  backends: string[]
  listeners: HaproxyListener[]
  certificates: string[]
  redirectToHttps: boolean
  clientTimeout: string
  inspectDelay: string
  compression: string
  compressedTypes: string[]
}

export const BLANK_HAPROXY_SERVICE: HaproxyService = {
  name: '',
  description: '',
  mode: '',
  port: '',
  backends: [],
  listeners: [],
  certificates: [],
  redirectToHttps: false,
  clientTimeout: '',
  inspectDelay: '',
  compression: '',
  compressedTypes: [],
  logs: [],
  headers: [],
  rules: [],
}

const SERVICE_PATHS: FieldPaths<Omit<HaproxyService, 'name' | 'listeners' | keyof CommonLists>> = {
  description: ['description'],
  mode: ['mode'],
  port: ['port'],
  backends: ['backend'],
  certificates: ['ssl', 'certificate'],
  redirectToHttps: ['redirect-http-to-https'],
  clientTimeout: ['timeout', 'client'],
  inspectDelay: ['tcp-request', 'inspect-delay'],
  compression: ['http-compression', 'algorithm'],
  compressedTypes: ['http-compression', 'mime-type'],
}

export const parseHaproxyServices = (loadBalancing: unknown): HaproxyService[] =>
  childEntries(child(loadBalancing, 'haproxy'), 'service').map(([name, node]) => ({
    ...readFields(node, BLANK_HAPROXY_SERVICE, SERVICE_PATHS),
    ...readCommonLists(node, 'backend'),
    name,
    listeners: readEntries<HaproxyListener, 'address'>(child(node, 'listen-address'), LISTENERS),
  }))

export function haproxyServiceToOps(before: HaproxyService | undefined, after: HaproxyService): ConfigOp[] {
  const path = haproxyServicePath(after.name.trim())
  const old = before ?? BLANK_HAPROXY_SERVICE
  return [
    ...fieldOps(path, old, after, SERVICE_PATHS, [['http-compression']]),
    ...entryOps<HaproxyListener, 'address'>({
      ...LISTENERS,
      path: [...path, 'listen-address'],
      before: old.listeners,
      after: after.listeners,
    }),
    ...commonListOps(path, 'backend', old, after),
  ]
}

// --- backends --------------------------------------------------------------------

export interface HaproxyBackend extends CommonLists {
  name: string
  description: string
  mode: string
  balance: string
  servers: HaproxyServer[]
  /** Its node alone already switches it on, with HAProxy's defaults. */
  httpCheck: boolean
  httpCheckMethod: string
  httpCheckUri: string
  httpCheckStatus: string
  httpCheckString: string
  healthCheck: string
  closeServer: boolean
  caCertificate: string
  noVerify: boolean
  /** Encrypts only the health checks. */
  checksOnly: boolean
  checkTimeout: string
  connectTimeout: string
  serverTimeout: string
  tunnelTimeout: string
}

export const BLANK_HAPROXY_BACKEND: HaproxyBackend = {
  name: '',
  description: '',
  mode: '',
  balance: '',
  servers: [],
  httpCheck: false,
  httpCheckMethod: '',
  httpCheckUri: '',
  httpCheckStatus: '',
  httpCheckString: '',
  healthCheck: '',
  closeServer: false,
  caCertificate: '',
  noVerify: false,
  checksOnly: false,
  checkTimeout: '',
  connectTimeout: '',
  serverTimeout: '',
  tunnelTimeout: '',
  logs: [],
  headers: [],
  rules: [],
}

const BACKEND_PATHS: FieldPaths<Omit<HaproxyBackend, 'name' | 'servers' | keyof CommonLists>> = {
  description: ['description'],
  mode: ['mode'],
  balance: ['balance'],
  httpCheck: ['http-check'],
  httpCheckMethod: ['http-check', 'method'],
  httpCheckUri: ['http-check', 'uri'],
  httpCheckStatus: ['http-check', 'expect', 'status'],
  httpCheckString: ['http-check', 'expect', 'string'],
  healthCheck: ['health-check'],
  closeServer: ['http-server-close'],
  caCertificate: ['ssl', 'ca-certificate'],
  noVerify: ['ssl', 'no-verify'],
  checksOnly: ['ssl', 'checks-only'],
  checkTimeout: ['timeout', 'check'],
  connectTimeout: ['timeout', 'connect'],
  serverTimeout: ['timeout', 'server'],
  tunnelTimeout: ['timeout', 'tunnel'],
}

export const parseHaproxyBackends = (loadBalancing: unknown): HaproxyBackend[] =>
  childEntries(child(loadBalancing, 'haproxy'), 'backend').map(([name, node]) => ({
    ...readFields(node, BLANK_HAPROXY_BACKEND, BACKEND_PATHS),
    ...readCommonLists(node, 'server'),
    name,
    servers: readEntries<HaproxyServer, 'name'>(child(node, 'server'), SERVERS),
  }))

export function haproxyBackendToOps(before: HaproxyBackend | undefined, after: HaproxyBackend): ConfigOp[] {
  const path = haproxyBackendPath(after.name.trim())
  const old = before ?? BLANK_HAPROXY_BACKEND
  const values = {
    ...after,
    // VyOS doesn't accept it in tcp mode.
    closeServer: after.closeServer && after.mode !== 'tcp',
    checksOnly: after.checksOnly && (after.caCertificate.trim() !== '' || after.noVerify),
    ...(!after.httpCheck && { httpCheckMethod: '', httpCheckUri: '', httpCheckStatus: '', httpCheckString: '' }),
  }
  return [
    ...fieldOps(path, old, values, BACKEND_PATHS, [['http-check']]),
    ...entryOps<HaproxyServer, 'name'>({
      ...SERVERS,
      path: [...path, 'server'],
      before: old.servers,
      after: after.servers.map((server) => (server.check ? server : { ...server, checkPort: '' })),
    }),
    ...commonListOps(path, 'server', old, after),
  ]
}

// --- how services use backends ---------------------------------------------------

/** The services that send requests to a backend, also through a rule. */
export function servicesUsing<S extends HaproxyService & { queued?: string }>(backend: string, services: S[]): S[] {
  return keptEntries(services).filter(
    ({ backends, rules }) => backends.includes(backend) || rules.some(({ target }) => target === backend),
  )
}

/** HAProxy doesn't start with such a pair. */
export const isWrongMode = (service: Pick<HaproxyService, 'mode'>, backend: Pick<HaproxyBackend, 'mode'>) =>
  service.mode !== 'tcp' && backend.mode === 'tcp'

/** What keeps VyOS from accepting the configuration. */
export function haproxyProblems(loadBalancing: unknown): string[] {
  const haproxy = child(loadBalancing, 'haproxy')
  if (haproxy === undefined) return []
  const problems: string[] = []
  if (childEntries(haproxy, 'service').length === 0) problems.push('HAProxy needs at least one service.')
  if (childEntries(haproxy, 'backend').length === 0) problems.push('HAProxy needs at least one backend with a server.')
  return problems
}

// --- settings --------------------------------------------------------------------

export interface HaproxySettings {
  maxConnections: string
  tlsVersion: string
  ciphers: string[]
  vrf: string
  checkTimeout: string
  connectTimeout: string
  clientTimeout: string
  serverTimeout: string
  tunnelTimeout: string
  logs: HaproxyLog[]
}

const BLANK_SETTINGS: HaproxySettings = {
  maxConnections: '',
  tlsVersion: '',
  ciphers: [],
  vrf: '',
  checkTimeout: '',
  connectTimeout: '',
  clientTimeout: '',
  serverTimeout: '',
  tunnelTimeout: '',
  logs: [],
}

const SETTINGS_PATHS: FieldPaths<Omit<HaproxySettings, 'logs'>> = {
  maxConnections: ['global-parameters', 'max-connections'],
  tlsVersion: ['global-parameters', 'tls-version-min'],
  ciphers: ['global-parameters', 'ssl-bind-ciphers'],
  vrf: ['vrf'],
  checkTimeout: ['timeout', 'check'],
  connectTimeout: ['timeout', 'connect'],
  clientTimeout: ['timeout', 'client'],
  serverTimeout: ['timeout', 'server'],
  tunnelTimeout: ['timeout', 'tunnel'],
}

export function parseHaproxySettings(loadBalancing: unknown): HaproxySettings {
  const haproxy = child(loadBalancing, 'haproxy')
  return {
    ...readFields(haproxy, BLANK_SETTINGS, SETTINGS_PATHS),
    logs: readLogs(child(haproxy, 'global-parameters')),
  }
}

export const haproxySettingsToOps = (before: HaproxySettings, after: HaproxySettings): ConfigOp[] => [
  ...fieldOps(haproxyPath(), before, after, SETTINGS_PATHS),
  ...logOps(haproxyPath('global-parameters'), before.logs, after.logs),
]

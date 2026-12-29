import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child } from './configTree'
import { numberError } from './fieldChecks'
import { isPublicAddress } from './tunnelAddresses'
import type { ConfigOp } from './vyosApi'

export const DEFAULT_PROXY_PORT = '3128'

export interface ProxyListen {
  address: string
  port: string
  /** Not for traffic that is redirected to it, but for devices that know it. */
  disableTransparent: boolean
}

/** Another proxy that this one asks. */
export interface CachePeer {
  name: string
  address: string
  type: string
  httpPort: string
  icpPort: string
  options: string
}

interface ProxyFields {
  defaultPort: string
  outgoingAddress: string
  appendDomain: string
  noAccessLog: boolean
  blockedDomains: string[]
  blockedTypes: string[]
  maxReply: string
  safePorts: string[]
  sslPorts: string[]
  cacheSize: string
  memorySize: string
  minObject: string
  maxObject: string
  uncachedDomains: string[]
}

interface LoginFields {
  method: string
  realm: string
  helpers: string
  loginMinutes: string
  server: string
  ldapPort: string
  startTls: boolean
  ldapVersion: string
  persistent: boolean
  baseDn: string
  bindDn: string
  password: Secret
  userAttribute: string
  filter: string
}

export interface WebproxyValues extends ProxyFields, LoginFields {
  listen: ProxyListen[]
  peers: CachePeer[]
  /** Whether there are settings for the login, even without a method. */
  hasLogin: boolean
  isSet: { password: boolean }
}

const PROXY_BLANK: ProxyFields = {
  defaultPort: '',
  outgoingAddress: '',
  appendDomain: '',
  noAccessLog: false,
  blockedDomains: [],
  blockedTypes: [],
  maxReply: '',
  safePorts: [],
  sslPorts: [],
  cacheSize: '',
  memorySize: '',
  minObject: '',
  maxObject: '',
  uncachedDomains: [],
}

const PROXY_PATHS: FieldPaths<ProxyFields> = {
  defaultPort: ['default-port'],
  outgoingAddress: ['outgoing-address'],
  appendDomain: ['append-domain'],
  noAccessLog: ['disable-access-log'],
  blockedDomains: ['domain-block'],
  blockedTypes: ['reply-block-mime'],
  maxReply: ['reply-body-max-size'],
  safePorts: ['safe-ports'],
  sslPorts: ['ssl-safe-ports'],
  cacheSize: ['cache-size'],
  memorySize: ['mem-cache-size'],
  minObject: ['minimum-object-size'],
  maxObject: ['maximum-object-size'],
  uncachedDomains: ['domain-noncache'],
}

const LOGIN_BLANK: LoginFields = {
  method: '',
  realm: '',
  helpers: '',
  loginMinutes: '',
  server: '',
  ldapPort: '',
  startTls: false,
  ldapVersion: '',
  persistent: false,
  baseDn: '',
  bindDn: '',
  password: undefined,
  userAttribute: '',
  filter: '',
}

const LOGIN_PATHS: FieldPaths<LoginFields> = {
  method: ['method'],
  realm: ['realm'],
  helpers: ['children'],
  loginMinutes: ['credentials-ttl'],
  server: ['ldap', 'server'],
  ldapPort: ['ldap', 'port'],
  startTls: ['ldap', 'use-ssl'],
  ldapVersion: ['ldap', 'version'],
  persistent: ['ldap', 'persistent-connection'],
  baseDn: ['ldap', 'base-dn'],
  bindDn: ['ldap', 'bind-dn'],
  password: ['ldap', 'password'],
  userAttribute: ['ldap', 'username-attribute'],
  filter: ['ldap', 'filter-expression'],
}

const LISTEN = {
  id: 'address' as const,
  blank: { port: '', disableTransparent: false },
  fields: { port: ['port'], disableTransparent: ['disable-transparent'] },
}

const PEER = {
  id: 'name' as const,
  blank: { address: '', type: '', httpPort: '', icpPort: '', options: '' },
  fields: {
    address: ['address'],
    type: ['type'],
    httpPort: ['http-port'],
    icpPort: ['icp-port'],
    options: ['options'],
  },
}

export const newListen = (): ProxyListen => ({ address: '', port: '', disableTransparent: true })
export const newPeer = (): CachePeer => ({ name: '', ...PEER.blank })

export const webproxyPath = (...rest: string[]) => ['service', 'webproxy', ...rest]

export function parseWebproxy(node: unknown): WebproxyValues & { enabled: boolean } {
  const login = child(node, 'authentication')
  return {
    ...readFields(node, PROXY_BLANK, PROXY_PATHS),
    ...readFields(login, LOGIN_BLANK, LOGIN_PATHS),
    enabled: node !== undefined,
    listen: readEntries<ProxyListen, 'address'>(child(node, 'listen-address'), LISTEN),
    peers: readEntries<CachePeer, 'name'>(child(node, 'cache-peer'), PEER),
    hasLogin: login !== undefined,
    isSet: { password: child(child(login, 'ldap'), 'password') !== undefined },
  }
}

export function webproxyToOps(before: WebproxyValues, after: WebproxyValues): ConfigOp[] {
  const login = webproxyPath('authentication')
  return [
    ...entryOps<ProxyListen, 'address'>({
      path: webproxyPath('listen-address'),
      before: before.listen,
      after: after.listen,
      ...LISTEN,
    }),
    ...fieldOps<ProxyFields>(webproxyPath(), before, after, PROXY_PATHS),
    ...entryOps<CachePeer, 'name'>({ path: webproxyPath('cache-peer'), before: before.peers, after: after.peers, ...PEER }),
    // VyOS rejects settings for a login without a method.
    ...(after.method
      ? fieldOps<LoginFields>(login, before, after, LOGIN_PATHS)
      : before.hasLogin && before.method
        ? [{ op: 'delete', path: login } satisfies ConfigOp]
        : []),
  ]
}

export const isTransparent = ({ listen }: Pick<WebproxyValues, 'listen'>) =>
  listen.some(({ disableTransparent }) => !disableTransparent)

/** Whether an address of the proxy can be reached from the internet, as far as
 * the addresses tell. */
export const isOpenToInternet = ({ listen }: Pick<WebproxyValues, 'listen'>) =>
  listen.some(({ address }) => ['0.0.0.0', '::'].includes(address.trim()) || isPublicAddress(address))

/** Squid sends everything to parents as soon as there is another proxy. */
export const hasNoParent = ({ peers }: Pick<WebproxyValues, 'peers'>) =>
  peers.length > 0 && !peers.some(({ type }) => !type || type === 'parent')

// --- checks -----------------------------------------------------------------------

/** Squid refuses to start if two proxies have the same address, unless their
 * options have different names. VyOS accepts the commit. */
export function peerAddressTwice(peer: CachePeer, peers: CachePeer[]): boolean {
  const isUnnamed = ({ address, options }: CachePeer) =>
    address.trim() === peer.address.trim() && !/(^|\s)name=/.test(options)
  return peer.address.trim() !== '' && isUnnamed(peer) && peers.filter(isUnnamed).length > 1
}

export function appendDomainError(input: string): string | undefined {
  if (input.trim() && !/^\.[A-Za-z0-9][-.A-Za-z0-9]*$/.test(input.trim())) return 'Enter a domain like .example.com.'
}

const SAFE_PORTS = ['21', '70', '80', '210', '280', '443', '488', '591', '777', '873']

export function safePortError(port: string): string | undefined {
  if (SAFE_PORTS.includes(port) || Number(port) > 1024) return 'Always allowed.'
  return numberError(port, 1, 1024)
}

export const sslPortError = (port: string) => (port === '443' ? 'Always allowed.' : numberError(port, 1, 65535))

export const mimeTypeError = (type: string) =>
  WEBPROXY_MIME_TYPES.includes(type) ? undefined : "VyOS doesn't know this type."

/** The only types that VyOS accepts. */
export const WEBPROXY_MIME_TYPES = [
  'application/andrew-inset',
  'application/mac-binhex40',
  'application/mac-compactpro',
  'application/macbinary',
  'application/macwriteii',
  'application/msword',
  'application/octet-stream',
  'application/oda',
  'application/pdf',
  'application/pict',
  'application/postscript',
  'application/smil',
  'application/vnd.lotus-1-2-3',
  'application/vnd.mif',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.wap.wbxml',
  'application/vnd.wap.wmlc',
  'application/vnd.wap.wmlscript',
  'application/vnd.wap.wmlscriptc',
  'application/x-arj-compressed',
  'application/x-bcpio',
  'application/x-cdlink',
  'application/x-chess-pgn',
  'application/x-cpio',
  'application/x-csh',
  'application/x-deflate',
  'application/x-director',
  'application/x-dvi',
  'application/x-futuresplash',
  'application/x-gtar',
  'application/x-hdf',
  'application/x-javascript',
  'application/x-koan',
  'application/x-latex',
  'application/x-lha-compressed',
  'application/x-netcdf',
  'application/x-rpm',
  'application/x-sh',
  'application/x-shar',
  'application/x-shockwave-flash',
  'application/x-stuffit',
  'application/x-sv4cpio',
  'application/x-sv4crc',
  'application/x-tar',
  'application/x-tcl',
  'application/x-tex',
  'application/x-texinfo',
  'application/x-troff',
  'application/x-troff-man',
  'application/x-troff-me',
  'application/x-troff-ms',
  'application/x-ustar',
  'application/x-wais-source',
  'application/x-xpinstall',
  'application/xhtml',
  'application/zip',
  'audio/basic',
  'audio/midi',
  'audio/mpeg',
  'audio/x-aiff',
  'audio/x-pn-realaudio',
  'audio/x-realaudio',
  'audio/x-wav',
  'chemical/x-pdb',
  'chemical/x-xyz',
  'image/bmp',
  'image/gif',
  'image/ief',
  'image/jpeg',
  'image/png',
  'image/tiff',
  'image/vnd.djvu',
  'image/vnd.wap.wbmp',
  'image/x-cmu-raster',
  'image/x-portable-anymap',
  'image/x-portable-bitmap',
  'image/x-portable-graymap',
  'image/x-portable-pixmap',
  'image/x-rgb',
  'image/x-xbitmap',
  'image/x-xpixmap',
  'image/x-xwindowdump',
  'model/iges',
  'model/mesh',
  'model/vrml',
  'text/css',
  'text/html',
  'text/plain',
  'text/richtext',
  'text/rtf',
  'text/sgml',
  'text/tab-separated-values',
  'text/x-setext',
  'text/xml',
  'video/mpeg',
  'video/quicktime',
  'video/vnd.mpegurl',
  'video/x-msvideo',
  'video/x-sgi-movie',
  'www/mime',
  'x-conference/x-cooltalk',
]

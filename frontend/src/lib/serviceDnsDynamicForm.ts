import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { childEntries, isFlagPresent } from './configTree'
import type { ConfigOp } from './vyosApi'

export const DYNAMIC_DNS_IP_VERSIONS = ['ipv4', 'ipv6', 'both']

/** The common ones. Which exist depends on the version of VyOS. */
export const DYNAMIC_DNS_PROTOCOLS = [
  'cloudflare',
  'ddns.fm',
  'digitalocean',
  'dnsexit2',
  'domeneshop',
  'duckdns',
  'dyndns2',
  'easydns',
  'freedns',
  'freemyip',
  'gandi',
  'godaddy',
  'he.net',
  'hetzner',
  'infomaniak',
  'inwx',
  'mythicdyn',
  'namecheap',
  'nfsn',
  'njalla',
  'noip',
  'nsupdate',
  'porkbun',
  'regfishde',
  'zoneedit1',
]

export interface DynamicDnsValues {
  description: string
  hostNames: string[]
  protocol: string
  server: string
  zone: string
  username: string
  password: Secret
  /** The path of a file on the router. Masked because of its name. */
  key: Secret
  /** Whether a website tells the address, instead of an interface. */
  web: boolean
  interface: string
  webUrl: string
  webSkip: string
  ipVersion: string
  ttl: string
  waitTime: string
  expiryTime: string
}

export interface DynamicDnsEntry extends DynamicDnsValues {
  name: string
  hasPassword: boolean
  hasKey: boolean
}

export interface DynamicDnsSettings {
  interval: string
  vrf: string
}

export const BLANK_DYNAMIC_DNS: DynamicDnsValues = {
  description: '',
  hostNames: [],
  protocol: '',
  server: '',
  zone: '',
  username: '',
  password: undefined,
  key: undefined,
  web: false,
  interface: '',
  webUrl: '',
  webSkip: '',
  ipVersion: '',
  ttl: '',
  waitTime: '',
  expiryTime: '',
}

const PATHS: FieldPaths<DynamicDnsValues> = {
  description: ['description'],
  hostNames: ['host-name'],
  protocol: ['protocol'],
  server: ['server'],
  zone: ['zone'],
  username: ['username'],
  password: ['password'],
  key: ['key'],
  web: ['address', 'web'],
  interface: ['address', 'interface'],
  webUrl: ['address', 'web', 'url'],
  webSkip: ['address', 'web', 'skip'],
  ipVersion: ['ip-version'],
  ttl: ['ttl'],
  waitTime: ['wait-time'],
  expiryTime: ['expiry-time'],
}

const SETTINGS_PATHS: FieldPaths<DynamicDnsSettings> = { interval: ['interval'], vrf: ['vrf'] }

export const dynamicDnsPath = () => ['service', 'dns', 'dynamic']
export const dynamicDnsEntryPath = (name: string) => [...dynamicDnsPath(), 'name', name]

export function parseDynamicDnsEntries(dynamic: unknown): DynamicDnsEntry[] {
  return childEntries(dynamic, 'name').map(([name, entry]) => ({
    ...readFields(entry, BLANK_DYNAMIC_DNS, PATHS),
    name,
    hasPassword: isFlagPresent(entry, 'password'),
    hasKey: isFlagPresent(entry, 'key'),
  }))
}

/** On while there is an entry: without any, VyOS stops the service. */
export function parseDynamicDns(node: unknown): DynamicDnsSettings & { enabled: boolean } {
  return {
    ...readFields(node, { interval: '', vrf: '' }, SETTINGS_PATHS),
    enabled: childEntries(node, 'name').length > 0,
  }
}

export function dynamicDnsSettingsToOps(before: DynamicDnsSettings, after: DynamicDnsSettings): ConfigOp[] {
  return fieldOps(dynamicDnsPath(), before, after, SETTINGS_PATHS)
}

/** `before` is undefined for a new entry. */
export function dynamicDnsEntryToOps(
  name: string,
  before: DynamicDnsEntry | undefined,
  after: DynamicDnsValues,
): ConfigOp[] {
  const old = before ?? BLANK_DYNAMIC_DNS
  return fieldOps<DynamicDnsValues>(
    dynamicDnsEntryPath(name),
    old,
    {
      ...after,
      // The website's options go with its node. Queued on their own, they
      // would bring it back.
      ...(after.web ? { interface: '' } : { webUrl: old.webUrl, webSkip: old.webSkip }),
      // VyOS rejects a password for this protocol.
      ...(after.protocol.trim() === 'nsupdate' && { password: before?.hasPassword ? null : undefined }),
    },
    PATHS,
  )
}

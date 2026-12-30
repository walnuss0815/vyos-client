import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

// The DHCP server can tell a DNS server the names of its devices (RFC 2136).
// VyOS does so as soon as there is a `dynamic-dns-update` node.

export const dnsUpdatePath = (base: string[]) => [...base, 'dhcp-server', 'dynamic-dns-update']

const dnsUpdateNode = (service: unknown) => child(child(service, 'dhcp-server'), 'dynamic-dns-update')

export const parseDnsUpdates = (service: unknown) => ({ enabled: dnsUpdateNode(service) !== undefined })

// --- settings

/** For all networks, or for one network or subnet. `enable`, `disable`, or
 * empty for what applies otherwise. */
export interface DnsUpdateValues {
  dnsSend: string
  dnsSuffix: string
  dnsReplaceNames: string
  dnsNamePrefix: string
  dnsTtlPercent: string
  dnsOnRenew: string
  dnsConflicts: string
  dnsOverrideClient: string
  dnsOverrideNoUpdate: string
  dnsBadCharacters: string
  dnsReplacement: string
}

export const DNS_NAME_MODES = ['never', 'when-not-present', 'when-present', 'always']

export const BLANK_DNS_UPDATE: DnsUpdateValues = {
  dnsSend: '',
  dnsSuffix: '',
  dnsReplaceNames: '',
  dnsNamePrefix: '',
  dnsTtlPercent: '',
  dnsOnRenew: '',
  dnsConflicts: '',
  dnsOverrideClient: '',
  dnsOverrideNoUpdate: '',
  dnsBadCharacters: '',
  dnsReplacement: '',
}

/** Below the DHCP server, a network or a subnet. */
export const DNS_UPDATE_PATHS: FieldPaths<DnsUpdateValues> = {
  dnsSend: ['dynamic-dns-update', 'send-updates'],
  dnsSuffix: ['dynamic-dns-update', 'qualifying-suffix'],
  dnsReplaceNames: ['dynamic-dns-update', 'replace-client-name'],
  dnsNamePrefix: ['dynamic-dns-update', 'generated-prefix'],
  dnsTtlPercent: ['dynamic-dns-update', 'ttl-percent'],
  dnsOnRenew: ['dynamic-dns-update', 'update-on-renew'],
  dnsConflicts: ['dynamic-dns-update', 'conflict-resolution'],
  dnsOverrideClient: ['dynamic-dns-update', 'override-client-update'],
  dnsOverrideNoUpdate: ['dynamic-dns-update', 'override-no-update'],
  dnsBadCharacters: ['dynamic-dns-update', 'hostname-char-set'],
  dnsReplacement: ['dynamic-dns-update', 'hostname-char-replacement'],
}

export const parseDnsUpdateSettings = (service: unknown): DnsUpdateValues =>
  readFields(child(service, 'dhcp-server'), BLANK_DNS_UPDATE, DNS_UPDATE_PATHS)

export const dnsUpdateSettingsToOps = (base: string[], before: DnsUpdateValues, after: DnsUpdateValues): ConfigOp[] =>
  fieldOps([...base, 'dhcp-server'], before, after, DNS_UPDATE_PATHS)

// --- zones

export type DnsZoneKind = 'forward-domain' | 'reverse-domain'

export interface DnsZone {
  name: string
  /** The name of a DnsKey. */
  keyName: string
  servers: DnsZoneServer[]
}

export interface DnsZoneServer {
  number: string
  address: string
  port: string
}

export const BLANK_DNS_ZONE: DnsZone = { name: '', keyName: '', servers: [{ number: '1', address: '', port: '' }] }

const SERVER = {
  id: 'number' as const,
  blank: { address: '', port: '' },
  fields: { address: ['address'], port: ['port'] },
}

export function blankDnsZoneServer(servers: DnsZoneServer[]): DnsZoneServer {
  return { number: String(Math.max(0, ...servers.map(({ number }) => Number(number))) + 1), ...SERVER.blank }
}

export const dnsZonePath = (base: string[], kind: DnsZoneKind, name: string) => [...dnsUpdatePath(base), kind, name]

export function parseDnsZones(service: unknown, kind: DnsZoneKind): DnsZone[] {
  return childEntries(dnsUpdateNode(service), kind).map(([name, node]) => ({
    ...readFields(node, { keyName: '' }, { keyName: ['key-name'] }),
    name,
    servers: readEntries<DnsZoneServer, 'number'>(child(node, 'dns-server'), SERVER),
  }))
}

/** The server compares whole names, which end with a dot. Without it, a zone
 * matches nothing. */
export const zoneName = (input: string) => input.trim().replace(/\.?$/, '.')

/** `before` is undefined for a new zone. */
export function dnsZoneToOps(
  base: string[],
  kind: DnsZoneKind,
  before: DnsZone | undefined,
  after: DnsZone,
): ConfigOp[] {
  const path = dnsZonePath(base, kind, before?.name ?? zoneName(after.name))
  const ops = [
    ...fieldOps(path, { keyName: before?.keyName ?? '' }, { keyName: after.keyName }, { keyName: ['key-name'] }),
    ...entryOps<DnsZoneServer, 'number'>({
      path: [...path, 'dns-server'],
      before: before?.servers ?? [],
      after: after.servers,
      ...SERVER,
    }),
  ]
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

// --- keys

export const DNS_KEY_ALGORITHMS = ['sha256', 'sha384', 'sha512', 'sha224', 'sha1', 'md5']

export interface DnsKey {
  name: string
  algorithm: string
  secret: Secret
  hasSecret: boolean
}

export const BLANK_DNS_KEY: DnsKey = { name: '', algorithm: 'sha256', secret: undefined, hasSecret: false }

export const dnsKeyPath = (base: string[], name: string) => [...dnsUpdatePath(base), 'tsig-key', name]

export function parseDnsKeys(service: unknown): DnsKey[] {
  return childEntries(dnsUpdateNode(service), 'tsig-key').map(([name, node]) => ({
    ...readFields(node, { algorithm: '' }, { algorithm: ['algorithm'] }),
    name,
    secret: undefined,
    hasSecret: child(node, 'secret') !== undefined,
  }))
}

type KeyFields = Pick<DnsKey, 'algorithm' | 'secret'>

export const dnsKeyToOps = (base: string[], before: DnsKey | undefined, after: DnsKey): ConfigOp[] =>
  fieldOps<KeyFields>(dnsKeyPath(base, after.name.trim()), before ?? { algorithm: '', secret: undefined }, after, {
    algorithm: ['algorithm'],
    secret: ['secret'],
  })

export function base64Error(input: string): string | undefined {
  const text = input.trim()
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 !== 0) {
    return 'Enter the key as the DNS server shows it: letters, digits, + and /, often with = at the end.'
  }
}

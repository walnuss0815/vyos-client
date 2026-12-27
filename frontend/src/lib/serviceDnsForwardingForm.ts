import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export const DNSSEC_MODES = ['off', 'process-no-validate', 'process', 'log-fail', 'validate']

export interface NameServer {
  address: string
  port: string
}

export interface DnsForwardingValues {
  listenAddresses: string[]
  port: string
  allowFrom: string[]
  nameServers: NameServer[]
  useSystem: boolean
  dhcpInterfaces: string[]
  sourceAddresses: string[]
  dnssec: string
  cacheSize: string
  negativeTtl: string
  ignoreHostsFile: boolean
  noServeRfc1918: boolean
}

export interface DnsForwardingConfig extends DnsForwardingValues {
  enabled: boolean
}

export interface DnsDomainValues {
  nameServers: NameServer[]
  noDnssec: boolean
  recursionDesired: boolean
}

export interface DnsDomain extends DnsDomainValues {
  name: string
}

const BLANK: DnsForwardingValues = {
  listenAddresses: [],
  port: '',
  allowFrom: [],
  nameServers: [],
  useSystem: false,
  dhcpInterfaces: [],
  sourceAddresses: [],
  dnssec: '',
  cacheSize: '',
  negativeTtl: '',
  ignoreHostsFile: false,
  noServeRfc1918: false,
}

const PATHS: FieldPaths<DnsForwardingValues> = {
  listenAddresses: ['listen-address'],
  port: ['port'],
  allowFrom: ['allow-from'],
  useSystem: ['system'],
  dhcpInterfaces: ['dhcp'],
  sourceAddresses: ['source-address'],
  dnssec: ['dnssec'],
  cacheSize: ['cache-size'],
  negativeTtl: ['negative-ttl'],
  ignoreHostsFile: ['ignore-hosts-file'],
  noServeRfc1918: ['no-serve-rfc1918'],
}

export const BLANK_DNS_DOMAIN: DnsDomainValues = { nameServers: [], noDnssec: false, recursionDesired: false }

const DOMAIN_PATHS: FieldPaths<DnsDomainValues> = { noDnssec: ['addnta'], recursionDesired: ['recursion-desired'] }

const NAME_SERVER = { id: 'address' as const, blank: { port: '' }, fields: { port: ['port'] } }

export const dnsForwardingPath = () => ['service', 'dns', 'forwarding']
export const dnsDomainPath = (name: string) => [...dnsForwardingPath(), 'domain', name]

const parseNameServers = (node: unknown) => readEntries<NameServer, 'address'>(child(node, 'name-server'), NAME_SERVER)

export function parseDnsForwarding(node: unknown): DnsForwardingConfig {
  return { ...readFields(node, BLANK, PATHS), enabled: node !== undefined, nameServers: parseNameServers(node) }
}

export function parseDnsDomains(forwarding: unknown): DnsDomain[] {
  return childEntries(forwarding, 'domain').map(([name, domain]) => ({
    ...readFields(domain, BLANK_DNS_DOMAIN, DOMAIN_PATHS),
    name,
    nameServers: parseNameServers(domain),
  }))
}

function nameServerOps(path: string[], before: NameServer[], after: NameServer[]): ConfigOp[] {
  return entryOps<NameServer, 'address'>({ path: [...path, 'name-server'], before, after, ...NAME_SERVER })
}

export function dnsForwardingToOps(before: DnsForwardingValues, after: DnsForwardingValues): ConfigOp[] {
  return [
    ...fieldOps(dnsForwardingPath(), before, after, PATHS),
    ...nameServerOps(dnsForwardingPath(), before.nameServers, after.nameServers),
  ]
}

/** `before` is undefined for a new domain. */
export function dnsDomainToOps(name: string, before: DnsDomainValues | undefined, after: DnsDomainValues): ConfigOp[] {
  const path = dnsDomainPath(name)
  const old = before ?? BLANK_DNS_DOMAIN
  return [...fieldOps(path, old, after, DOMAIN_PATHS), ...nameServerOps(path, old.nameServers, after.nameServers)]
}

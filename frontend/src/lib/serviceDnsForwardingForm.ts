import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export const DNSSEC_MODES = ['off', 'process-no-validate', 'process', 'log-fail', 'validate']

export interface NameServer {
  address: string
  port: string
}

export const NXDOMAIN_MODES = ['no', 'dnssec', 'yes']
export const ZONE_CHECKS = ['ignore', 'validate', 'require']

/** A zone that is loaded from another server as a whole. */
export interface CachedZone {
  name: string
  url: string
  server: string
  timeout: string
  onlyAtStart: boolean
  interval: string
  retryInterval: string
  maxSize: string
  dnssec: string
  zonemd: string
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
  minimumTtl: string
  refreshPercent: string
  staleExtensions: string
  belowMissing: string
  timeout: string
  neverAsk: string[]
  alwaysRetry: string[]
  securityPollDomain: string
  dns64Prefix: string
  subnetReceivers: string[]
  subnetClients: string[]
  subnetBits: string
  zones: CachedZone[]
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
  minimumTtl: '',
  refreshPercent: '',
  staleExtensions: '',
  belowMissing: '',
  timeout: '',
  neverAsk: [],
  alwaysRetry: [],
  securityPollDomain: '',
  dns64Prefix: '',
  subnetReceivers: [],
  subnetClients: [],
  subnetBits: '',
  zones: [],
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
  minimumTtl: ['minimum-ttl-override'],
  refreshPercent: ['ttl-percent'],
  staleExtensions: ['serve-stale-extension'],
  belowMissing: ['nothing-below-nxdomain'],
  timeout: ['timeout'],
  neverAsk: ['recursion-exclude-address'],
  alwaysRetry: ['exclude-throttle-address'],
  securityPollDomain: ['options', 'security-status-poll-domain'],
  dns64Prefix: ['dns64-prefix'],
  subnetReceivers: ['options', 'edns-subnet-allow-list'],
  subnetClients: ['options', 'ecs-add-for'],
  subnetBits: ['options', 'ecs-ipv4-bits'],
}

const BLANK_ZONE: Omit<CachedZone, 'name'> = {
  url: '',
  server: '',
  timeout: '',
  onlyAtStart: false,
  interval: '',
  retryInterval: '',
  maxSize: '',
  dnssec: '',
  zonemd: '',
}

const ZONE = {
  id: 'name' as const,
  blank: BLANK_ZONE,
  fields: {
    url: ['source', 'url'],
    server: ['source', 'axfr'],
    timeout: ['options', 'timeout'],
    onlyAtStart: ['options', 'refresh', 'on-reload'],
    interval: ['options', 'refresh', 'interval'],
    retryInterval: ['options', 'retry-interval'],
    maxSize: ['options', 'max-zone-size'],
    dnssec: ['options', 'dnssec'],
    zonemd: ['options', 'zonemd'],
  },
}

export const blankCachedZone = (): CachedZone => ({ name: '', ...BLANK_ZONE })

export const BLANK_DNS_DOMAIN: DnsDomainValues = { nameServers: [], noDnssec: false, recursionDesired: false }

const DOMAIN_PATHS: FieldPaths<DnsDomainValues> = { noDnssec: ['addnta'], recursionDesired: ['recursion-desired'] }

const NAME_SERVER = { id: 'address' as const, blank: { port: '' }, fields: { port: ['port'] } }

export const dnsForwardingPath = () => ['service', 'dns', 'forwarding']
export const dnsDomainPath = (name: string) => [...dnsForwardingPath(), 'domain', name]

const parseNameServers = (node: unknown) => readEntries<NameServer, 'address'>(child(node, 'name-server'), NAME_SERVER)

export function parseDnsForwarding(node: unknown): DnsForwardingConfig {
  return {
    ...readFields(node, BLANK, PATHS),
    enabled: node !== undefined,
    nameServers: parseNameServers(node),
    zones: readEntries<CachedZone, 'name'>(child(node, 'zone-cache'), ZONE),
  }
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
    ...entryOps<CachedZone, 'name'>({
      path: [...dnsForwardingPath(), 'zone-cache'],
      before: before.zones,
      after: after.zones,
      ...ZONE,
    }),
  ]
}

/** `before` is undefined for a new domain. */
export function dnsDomainToOps(name: string, before: DnsDomainValues | undefined, after: DnsDomainValues): ConfigOp[] {
  const path = dnsDomainPath(name)
  const old = before ?? BLANK_DNS_DOMAIN
  return [...fieldOps(path, old, after, DOMAIN_PATHS), ...nameServerOps(path, old.nameServers, after.nameServers)]
}

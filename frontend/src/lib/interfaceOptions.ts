import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { child, entriesOf } from './configTree'
import { numberError, prefixError } from './fieldChecks'
import { compareNames } from './sortable'
import type { ConfigOp } from './vyosApi'

/** The options that are the same for most types of interfaces and VLANs.
 * Each type has some or all of them. */
export interface InterfaceOptions {
  description: string
  disabled: boolean
  /** Addresses with a prefix length, "dhcp" and "dhcpv6". */
  addresses: string[]
  vrf: string
  mtu: string
  mac: string
  noLinkDetect: boolean

  mssIpv4: string
  mssIpv6: string

  arpCacheTimeout: string
  sourceValidationIpv4: string
  noForwardingIpv4: boolean
  directedBroadcast: boolean
  noArpFilter: boolean
  arpAccept: boolean
  arpAnnounce: boolean
  arpIgnore: boolean
  proxyArp: boolean
  proxyArpPvlan: boolean

  autoconf: boolean
  /** Only together with `autoconf`. */
  interfaceId: string
  eui64Prefixes: string[]
  noLinkLocal: boolean
  reachableTime: string
  acceptDad: string
  dadTransmits: string
  sourceValidationIpv6: string
  noForwardingIpv6: boolean

  mirrorIngress: string
  mirrorEgress: string
  redirect: string

  dhcpClientId: string
  dhcpVendorClass: string
  dhcpUserClass: string
  dhcpHostName: string
  dhcpRouteDistance: string
  dhcpNoDefaultRoute: boolean
  dhcpMtu: boolean
  dhcpReject: string[]

  dhcpv6Duid: string
  dhcpv6RapidCommit: boolean
  dhcpv6Temporary: boolean
  dhcpv6ParametersOnly: boolean
  dhcpv6NoDns: boolean
  dhcpv6NoDomain: boolean
  dhcpv6NoRelease: boolean
  prefixRequests: PrefixRequest[]
}

/** Asks the provider for a block of IPv6 addresses (prefix delegation). */
export interface PrefixRequest {
  /** The number of the request. */
  id: string
  length: string
  networks: PrefixNetwork[]
}

/** A network of this router that gets a part of the block. */
export interface PrefixNetwork {
  /** The interface. */
  name: string
  part: string
  /** The end of the router's own address, as a number. */
  address: string
}

export const blankInterfaceOptions: InterfaceOptions = {
  description: '',
  disabled: false,
  addresses: [],
  vrf: '',
  mtu: '',
  mac: '',
  noLinkDetect: false,
  mssIpv4: '',
  mssIpv6: '',
  arpCacheTimeout: '',
  sourceValidationIpv4: '',
  noForwardingIpv4: false,
  directedBroadcast: false,
  noArpFilter: false,
  arpAccept: false,
  arpAnnounce: false,
  arpIgnore: false,
  proxyArp: false,
  proxyArpPvlan: false,
  autoconf: false,
  interfaceId: '',
  eui64Prefixes: [],
  noLinkLocal: false,
  reachableTime: '',
  acceptDad: '',
  dadTransmits: '',
  sourceValidationIpv6: '',
  noForwardingIpv6: false,
  mirrorIngress: '',
  mirrorEgress: '',
  redirect: '',
  dhcpClientId: '',
  dhcpVendorClass: '',
  dhcpUserClass: '',
  dhcpHostName: '',
  dhcpRouteDistance: '',
  dhcpNoDefaultRoute: false,
  dhcpMtu: false,
  dhcpReject: [],
  dhcpv6Duid: '',
  dhcpv6RapidCommit: false,
  dhcpv6Temporary: false,
  dhcpv6ParametersOnly: false,
  dhcpv6NoDns: false,
  dhcpv6NoDomain: false,
  dhcpv6NoRelease: false,
  prefixRequests: [],
}

const OPTION_PATHS: FieldPaths<InterfaceOptions> = {
  description: ['description'],
  disabled: ['disable'],
  addresses: ['address'],
  vrf: ['vrf'],
  mtu: ['mtu'],
  mac: ['mac'],
  noLinkDetect: ['disable-link-detect'],
  mssIpv4: ['ip', 'adjust-mss'],
  mssIpv6: ['ipv6', 'adjust-mss'],
  arpCacheTimeout: ['ip', 'arp-cache-timeout'],
  sourceValidationIpv4: ['ip', 'source-validation'],
  noForwardingIpv4: ['ip', 'disable-forwarding'],
  directedBroadcast: ['ip', 'enable-directed-broadcast'],
  noArpFilter: ['ip', 'disable-arp-filter'],
  arpAccept: ['ip', 'enable-arp-accept'],
  arpAnnounce: ['ip', 'enable-arp-announce'],
  arpIgnore: ['ip', 'enable-arp-ignore'],
  proxyArp: ['ip', 'enable-proxy-arp'],
  proxyArpPvlan: ['ip', 'proxy-arp-pvlan'],
  autoconf: ['ipv6', 'address', 'autoconf'],
  interfaceId: ['ipv6', 'address', 'interface-identifier'],
  eui64Prefixes: ['ipv6', 'address', 'eui64'],
  noLinkLocal: ['ipv6', 'address', 'no-default-link-local'],
  reachableTime: ['ipv6', 'base-reachable-time'],
  acceptDad: ['ipv6', 'accept-dad'],
  dadTransmits: ['ipv6', 'dup-addr-detect-transmits'],
  sourceValidationIpv6: ['ipv6', 'source-validation'],
  noForwardingIpv6: ['ipv6', 'disable-forwarding'],
  mirrorIngress: ['mirror', 'ingress'],
  mirrorEgress: ['mirror', 'egress'],
  redirect: ['redirect'],
  dhcpClientId: ['dhcp-options', 'client-id'],
  dhcpVendorClass: ['dhcp-options', 'vendor-class-id'],
  dhcpUserClass: ['dhcp-options', 'user-class'],
  dhcpHostName: ['dhcp-options', 'host-name'],
  dhcpRouteDistance: ['dhcp-options', 'default-route-distance'],
  dhcpNoDefaultRoute: ['dhcp-options', 'no-default-route'],
  dhcpMtu: ['dhcp-options', 'mtu'],
  dhcpReject: ['dhcp-options', 'reject'],
  dhcpv6Duid: ['dhcpv6-options', 'duid'],
  dhcpv6RapidCommit: ['dhcpv6-options', 'rapid-commit'],
  dhcpv6Temporary: ['dhcpv6-options', 'temporary'],
  dhcpv6ParametersOnly: ['dhcpv6-options', 'parameters-only'],
  dhcpv6NoDns: ['dhcpv6-options', 'no-request-dns'],
  dhcpv6NoDomain: ['dhcpv6-options', 'no-request-domain-name'],
  dhcpv6NoRelease: ['dhcpv6-options', 'no-release'],
}

const REQUEST_FIELDS = { id: 'id' as const, blank: { length: '', networks: [] }, fields: { length: ['length'] } }
const NETWORK_FIELDS = {
  id: 'name' as const,
  blank: { part: '', address: '' },
  fields: { part: ['sla-id'], address: ['address'] },
}

export const parseInterfaceOptions = (node: unknown): InterfaceOptions => ({
  ...readFields(node, blankInterfaceOptions, OPTION_PATHS),
  prefixRequests: entriesOf(child(child(node, 'dhcpv6-options'), 'pd')).map(([id, request]) => ({
    id,
    length: readFields({ request }, { length: '' }, { length: ['request', 'length'] }).length,
    networks: readEntries<PrefixNetwork, 'name'>(child(request, 'interface'), NETWORK_FIELDS),
  })),
})

/** `path` is the interface's node. Type-specific options have ops of their
 * own. `nodes` are more of those that must not stay empty, see fieldOps. */
export function interfaceOptionOps(
  path: string[],
  before: InterfaceOptions,
  after: InterfaceOptions,
  nodes: string[][] = [],
): ConfigOp[] {
  const requests = [...path, 'dhcpv6-options', 'pd']
  return [
    // With an empty `mirror`, VyOS rejects `redirect`.
    ...fieldOps(path, before, after, OPTION_PATHS, [['mirror'], ...nodes]),
    ...entryOps<PrefixRequest, 'id'>({
      path: requests,
      before: before.prefixRequests,
      after: after.prefixRequests,
      ...REQUEST_FIELDS,
    }),
    ...after.prefixRequests.flatMap(({ id, networks }) =>
      entryOps<PrefixNetwork, 'name'>({
        path: [...requests, id.trim(), 'interface'],
        before: before.prefixRequests.find((request) => request.id === id.trim())?.networks ?? [],
        after: networks,
        ...NETWORK_FIELDS,
      }),
    ),
  ]
}

/** The default route that the interface brings with DHCP, as a text that
 * changes with it. */
export function dhcpDefaultRoute(values: InterfaceOptions): string | undefined {
  const { disabled, addresses, dhcpNoDefaultRoute, dhcpRouteDistance, vrf } = values
  if (disabled || dhcpNoDefaultRoute || !addresses.includes('dhcp')) return
  return `${vrf.trim()} ${dhcpRouteDistance.trim() || '210'}`
}

// --- prefix delegation -------------------------------------------------------

/** How many networks fit into a prefix. Each of them is a /64. */
export const networksIn = (length: string): number => 2 ** (64 - Number(length.trim() || '64'))

/** The parts that the networks get. VyOS numbers those without one by the
 * order of their names. */
export function partsOf(networks: PrefixNetwork[]): number[] {
  const names = networks.map(({ name }) => name.trim()).sort(compareNames)
  return networks.map(({ name, part }) => (part.trim() ? Number(part) : names.indexOf(name.trim())))
}

export function nextPart(networks: PrefixNetwork[]): string {
  const used = partsOf(networks)
  let part = 0
  while (used.includes(part)) part++
  return String(part)
}

export function partError(networks: PrefixNetwork[], index: number): string | undefined {
  const parts = partsOf(networks)
  const same = networks.find((_, i) => i !== index && parts[i] === parts[index])
  return numberError(networks[index].part, 0, 65535) ?? (same && `${same.name.trim() || 'Another network'} already gets this part.`)
}

// --- checks ----------------------------------------------------------------

export const AUTOMATIC_MSS = 'clamp-mss-to-pmtu'

export function mssError(input: string): string | undefined {
  if (input.trim() !== AUTOMATIC_MSS && numberError(input, 536, 65535)) {
    return `Enter a number from 536 to 65535, or ${AUTOMATIC_MSS}.`
  }
}

export function eui64Error(input: string): string | undefined {
  return prefixError(input, true) ?? (input.trim().endsWith('/64') ? undefined : 'Enter a prefix with /64.')
}

/** The texts that a DHCP client sends. */
export function dhcpTextError(input: string): string | undefined {
  if (input && !/^[-\w.\s]+$/.test(input) && !/^([\da-f]{2}:){2,}[\da-f]{2}$/i.test(input)) {
    return 'Use only letters, digits, spaces and - _ . or bytes like 01:52:54:00.'
  }
}

export function interfaceIdError(input: string): string | undefined {
  const id = input.trim()
  if (id && !/^::[\da-f]{1,4}(:[\da-f]{1,4}){0,3}$/i.test(id)) return 'Enter the last part of an address, like ::1 or ::a:b:c:d.'
}

/** VyOS gives every interface an IPv6 address by itself, and needs an MTU of
 * 1280 for that. */
export function mtuIpv6Error({
  mtu,
  addresses,
  noLinkLocal,
  autoconf,
  interfaceId,
  eui64Prefixes,
}: InterfaceOptions): string | undefined {
  if (!mtu.trim() || Number(mtu) >= 1280) return
  if (autoconf || interfaceId || eui64Prefixes.length > 0 || addresses.some((address) => address === 'dhcpv6' || address.includes(':'))) {
    return 'IPv6 needs at least 1280. Remove the IPv6 addresses for a smaller one.'
  }
  if (!noLinkLocal) return 'IPv6 needs at least 1280. For a smaller one, check "No link-local address" in the IPv6 options.'
}

/** What is wrong with the interface that gets a copy of the traffic of `name`. */
export function mirrorError(target: string, name: string): string | undefined {
  if (target.trim() && target.trim() === name) return 'Choose another interface than this one.'
}

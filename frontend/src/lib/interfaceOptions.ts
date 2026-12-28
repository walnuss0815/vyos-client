import { fieldOps, readFields, type FieldPaths } from './configOps'
import { numberError, prefixError } from './fieldChecks'
import { blankInterface, INTERFACE_PATHS, type InterfaceValues } from './interfaceConfigForm'
import type { ConfigOp } from './vyosApi'

/** The options that are the same for most types of interfaces and VLANs.
 * Each type has some or all of them. */
export interface InterfaceOptions extends InterfaceValues {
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
}

export const blankInterfaceOptions: InterfaceOptions = {
  ...blankInterface,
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
}

const OPTION_PATHS: FieldPaths<InterfaceOptions> = {
  ...INTERFACE_PATHS,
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
}

export const parseInterfaceOptions = (node: unknown): InterfaceOptions =>
  readFields(node, blankInterfaceOptions, OPTION_PATHS)

/** `path` is the interface's node. Type-specific options have ops of their own. */
export const interfaceOptionOps = (path: string[], before: InterfaceOptions, after: InterfaceOptions): ConfigOp[] =>
  // With an empty `mirror`, VyOS rejects `redirect`.
  fieldOps(path, before, after, OPTION_PATHS, [['mirror']])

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

export function interfaceIdError(input: string): string | undefined {
  const id = input.trim()
  if (id && !/^::[\da-f]{1,4}(:[\da-f]{1,4}){0,3}$/i.test(id)) return 'Enter the last part of an address, like ::1 or ::a:b:c:d.'
}

/** VyOS gives every interface an IPv6 address by itself, and needs an MTU of
 * 1280 for that. */
export function mtuIpv6Error({ mtu, addresses, noLinkLocal, autoconf, eui64Prefixes }: InterfaceOptions): string | undefined {
  if (!mtu.trim() || Number(mtu) >= 1280) return
  if (autoconf || eui64Prefixes.length > 0 || addresses.some((address) => address === 'dhcpv6' || address.includes(':'))) {
    return 'IPv6 needs at least 1280. Remove the IPv6 addresses for a smaller one.'
  }
  if (!noLinkLocal) return 'IPv6 needs at least 1280. For a smaller one, check "No link-local address" in the IPv6 options.'
}

/** What is wrong with the interface that gets a copy of the traffic of `name`. */
export function mirrorError(target: string, name: string): string | undefined {
  if (target.trim() && target.trim() === name) return 'Choose another interface than this one.'
}

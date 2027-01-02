import { ipv4ToInt } from './ipv4'
import { ipv6ToInt } from './ipv6'

/** What the host in the address bar says about how the user reaches this app: an address of the router, or of a
 * proxy; a name, which can stand for any address; or a loopback address, such as of an SSH tunnel, whose other
 * end is not known. */
export type AddressBar = { kind: 'address'; address: string } | { kind: 'name' } | { kind: 'tunnel' }

const bare = (hostname: string) => hostname.replace(/^\[|\]$/g, '')

/** Whether it is a loopback address, with or without the brackets of an address bar. Not for names. */
export const isLoopbackAddress = (address: string) =>
  ipv4ToInt(address) !== undefined ? address.startsWith('127.') : ipv6ToInt(bare(address)) === 1n

/** `hostname` is that of `location`, where an IPv6 address has brackets. */
export function addressBar(hostname: string): AddressBar {
  const host = bare(hostname)
  if (host === 'localhost' || isLoopbackAddress(host)) return { kind: 'tunnel' }
  return ipv4ToInt(host) !== undefined || host.includes(':') ? { kind: 'address', address: host } : { kind: 'name' }
}

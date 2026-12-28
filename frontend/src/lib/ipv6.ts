import { ipv6Groups } from './fieldChecks'

/** An IPv6 address as a number, or undefined if it isn't one. */
export function ipv6ToInt(address: string): bigint | undefined {
  return ipv6Groups(address.trim())?.reduce((sum, group) => sum * 65536n + BigInt(group), 0n)
}

/** The number of addresses from `start` to `stop`, or 0 if they are no range. */
export function ipv6RangeSize(start: string, stop: string): bigint {
  const [first, last] = [ipv6ToInt(start), ipv6ToInt(stop)]
  return first === undefined || last === undefined || last < first ? 0n : last - first + 1n
}

/** The number of addresses in a prefix such as 2001:db8::/64, or 0 if it is
 * none. */
export function ipv6PrefixSize(prefix: string): bigint {
  const length = /^[^/]+\/(\d{1,3})$/.exec(prefix.trim())?.[1]
  return length === undefined || Number(length) > 128 ? 0n : 1n << BigInt(128 - Number(length))
}

/** Whether an address, or the start of a prefix, is in a network such as
 * 2001:db8::/64. False if one of them is invalid. */
export function isInIpv6Network(address: string, network: string): boolean {
  const [start, length] = network.trim().split('/')
  const [value, first] = [ipv6ToInt(address), ipv6ToInt(start)]
  if (value === undefined || first === undefined || !/^\d{1,3}$/.test(length ?? '') || Number(length) > 128)
    return false
  const hostBits = BigInt(128 - Number(length))
  return value >> hostBits === first >> hostBits
}

/** The opposite of ipv6ToInt, in the short form: 2001:db8::1. */
export function formatIpv6(value: bigint): string {
  const groups = Array.from({ length: 8 }, (_, i) => ((value >> BigInt(112 - 16 * i)) & 0xffffn).toString(16))
  return new URL(`http://[${groups.join(':')}]`).hostname.slice(1, -1)
}

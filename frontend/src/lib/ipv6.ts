import { ipv6Groups } from './fieldChecks'

/** An IPv6 address as a number, or undefined if it isn't one. */
export function ipv6ToInt(address: string): bigint | undefined {
  return ipv6Groups(address.trim())?.reduce((sum, group) => sum * 65536n + BigInt(group), 0n)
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

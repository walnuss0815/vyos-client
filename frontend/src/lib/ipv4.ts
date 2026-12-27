// Small IPv4 arithmetic helpers, mostly for DHCP. See ipv6.ts for IPv6.

/** Parses a dotted-quad IPv4 address into its 32-bit integer form.
 * Returns undefined for anything that isn't exactly 4 valid octets
 * (0-255) - deliberately strict, since a malformed range boundary
 * should degrade to "can't size this range" rather than silently
 * producing a wrong number. */
export function ipv4ToInt(address: string): number | undefined {
  const parts = address.trim().split('.')
  if (parts.length !== 4) return undefined

  let result = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return undefined
    const octet = Number(part)
    if (octet > 255) return undefined
    result = result * 256 + octet
  }
  return result
}

/** The number of addresses from `start` to `stop`, inclusive. Returns
 * 0 if either bound doesn't parse, or if stop is before start (rather
 * than a negative number a caller might accidentally sum in). */
export function ipv4RangeSize(start: string, stop: string): number {
  const startInt = ipv4ToInt(start)
  const stopInt = ipv4ToInt(stop)
  if (startInt === undefined || stopInt === undefined || stopInt < startInt) return 0
  return stopInt - startInt + 1
}

/** Whether an address, or the start of a prefix, is in a network such as
 * 192.0.2.0/24. False if one of them is invalid. */
export function isInIpv4Network(address: string, network: string): boolean {
  const [start, length] = network.trim().split('/')
  const [value, first] = [ipv4ToInt(address.trim().split('/')[0]), ipv4ToInt(start)]
  if (value === undefined || first === undefined || !/^\d{1,2}$/.test(length ?? '') || Number(length) > 32) return false
  const size = 2 ** (32 - Number(length))
  return Math.floor(value / size) === Math.floor(first / size)
}

/** Whether `address` falls within [start, stop], inclusive. Returns
 * false (not "unknown") if any of the three fail to parse - this is
 * used for an advisory warning (see
 * dhcpPoolUtilization.ts's isAddressInDynamicRange), not a validator,
 * so a malformed range simply doesn't trigger it rather than being
 * treated as a match. */
export function isIpv4InRange(address: string, start: string, stop: string): boolean {
  const addrInt = ipv4ToInt(address)
  const startInt = ipv4ToInt(start)
  const stopInt = ipv4ToInt(stop)
  if (addrInt === undefined || startInt === undefined || stopInt === undefined) return false
  return addrInt >= startInt && addrInt <= stopInt
}

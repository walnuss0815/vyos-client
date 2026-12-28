import { ipv4ToInt } from './ipv4'
import { ipv6ToInt } from './ipv6'

const AFTER_IPV4 = 1n << 32n
const LAST = 1n << 129n

/** Sorts addresses and prefixes by their numbers, IPv4 before IPv6. `index` is
 * the place of each, to compare them in a table: reading the addresses each
 * time is slow with thousands of them. */
export function sortByAddress<T extends { address: string }>(rows: T[]): (T & { index: number })[] {
  return rows
    .map((row) => ({ row, position: positionOf(row.address) }))
    .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
    .map(({ row }, index) => ({ ...row, index }))
}

function positionOf(text: string): bigint {
  const address = text.split('/')[0]
  const ipv4 = ipv4ToInt(address)
  if (ipv4 !== undefined) return BigInt(ipv4)
  const ipv6 = ipv6ToInt(address)
  return ipv6 === undefined ? LAST : AFTER_IPV4 + ipv6
}

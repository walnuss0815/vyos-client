import { ipv4ToInt } from './ipv4'
import { formatIpv6, ipv6ToInt } from './ipv6'

interface Range {
  ipv6: boolean
  length: number
  first: bigint
  last: bigint
}

/** The network that an address with a prefix length is in. */
function rangeOf(address: string): Range | undefined {
  const [host, prefix] = address.trim().split('/')
  const ipv6 = host.includes(':')
  const bits = ipv6 ? 128 : 32
  const value = ipv6 ? ipv6ToInt(host) : ipv4ToInt(host)
  const length = prefix === undefined ? bits : Number(prefix)
  if (value === undefined || !(length >= 0 && length <= bits)) return
  const size = 1n << BigInt(bits - length)
  const first = (BigInt(value) / size) * size
  return { ipv6, length, first, last: first + size - 1n }
}

/** The next free address in the network of `own`, an address of the router
 * such as 10.10.0.1/24. `used` are addresses and networks. */
export function nextFreeAddress(own: string, used: string[]): string | undefined {
  const network = rangeOf(own)
  const router = rangeOf(own.split('/')[0])
  if (!network || !router) return
  // Bigger networks than the tunnel, such as 0.0.0.0/0, don't use it up.
  const taken = [router, ...used.map(rangeOf)].filter(
    (range) => range !== undefined && range.ipv6 === network.ipv6 && range.length >= network.length,
  ) as Range[]
  const hasBroadcast = !network.ipv6 && network.length < 31
  const last = hasBroadcast ? network.last - 1n : network.last
  let free = network.length < (network.ipv6 ? 127 : 31) ? network.first + 1n : network.first
  for (;;) {
    const hit = taken.find((range) => range.first <= free && free <= range.last)
    if (!hit) break
    free = hit.last + 1n
  }
  if (free > last) return
  return network.ipv6 ? `${formatIpv6(free)}/128` : `${[24n, 16n, 8n, 0n].map((bits) => (free >> bits) & 255n).join('.')}/32`
}

/** The network of `address` with its prefix length: 10.10.0.0/24 for 10.10.0.1/24. */
export function networkOfAddress(address: string): string | undefined {
  const range = rangeOf(address)
  if (!range) return
  const { first, ipv6, length } = range
  return `${ipv6 ? formatIpv6(first) : [24n, 16n, 8n, 0n].map((bits) => (first >> bits) & 255n).join('.')}/${length}`
}

/** Whether both are the same network, in whatever way they are written. */
export function isSameNetwork(a: string, b: string): boolean {
  const [one, two] = [rangeOf(a), rangeOf(b)]
  return !!one && !!two && one.ipv6 === two.ipv6 && one.first === two.first && one.length === two.length
}

/** Whether an address can be reached from the internet, as far as it tells. */
export function isPublicAddress(address: string): boolean {
  const value = rangeOf(address)
  const privateNetworks = [
    '0.0.0.0/8',
    '10.0.0.0/8',
    '100.64.0.0/10',
    '127.0.0.0/8',
    '169.254.0.0/16',
    '172.16.0.0/12',
    '192.168.0.0/16',
    '224.0.0.0/3',
  ].map(rangeOf)
  if (!value) return false
  if (value.ipv6) return value.first >> 125n === 1n
  return !privateNetworks.some((range) => range!.first <= value.first && value.first <= range!.last)
}

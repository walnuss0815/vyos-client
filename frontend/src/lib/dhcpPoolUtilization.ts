import { ipv4RangeSize, isIpv4InRange } from './ipv4'
import { ipv6PrefixSize, ipv6RangeSize } from './ipv6'
import type { DhcpNetwork } from './serviceDhcpServerForm'
import type { Dhcpv6Network } from './serviceDhcpv6ServerForm'
import type { DHCPLease, Dhcpv6Lease } from './vyosApi'

export interface PoolUtilization {
  /** The addresses in all ranges, without subtracting the excluded ones. */
  size: number
  leased: number
  /** From 0 to 100. */
  usagePercent: number
}

/** `leases` are those of all networks. */
export function computePoolUtilization(network: DhcpNetwork, leases: DHCPLease[]): PoolUtilization {
  const size = network.subnets
    .flatMap((subnet) => subnet.ranges)
    .reduce((sum, range) => sum + ipv4RangeSize(range.start, range.stop), 0)
  const leased = leases.filter((lease) => lease.pool === network.name).length
  return { size, leased, usagePercent: percent(leased, size) }
}

export interface Dhcpv6PoolUtilization extends PoolUtilization {
  /** Prefixes given to other routers. They don't come from the ranges. */
  prefixes: number
}

/** `leases` are those of all networks. */
export function computeDhcpv6Utilization(network: Dhcpv6Network, leases: Dhcpv6Lease[]): Dhcpv6PoolUtilization {
  const size = Number(
    network.subnets
      .flatMap((subnet) => subnet.ranges)
      .reduce((sum, { start, stop, prefix }) => sum + (prefix ? ipv6PrefixSize(prefix) : ipv6RangeSize(start, stop)), 0n),
  )
  const own = leases.filter((lease) => lease.pool === network.name)
  const prefixes = own.filter((lease) => lease.delegated).length
  const leased = own.length - prefixes
  return { size, leased, usagePercent: percent(leased, size), prefixes }
}

function percent(leased: number, size: number): number {
  return size > 0 ? Math.min(100, Math.round((leased / size) * 100)) : 0
}

/** Whether the server could also give `address` to another device. */
export function isAddressInDynamicRange(
  address: string,
  { ranges, excludes }: { ranges: { start: string; stop: string }[]; excludes: string[] },
): boolean {
  return !excludes.includes(address.trim()) && ranges.some(({ start, stop }) => isIpv4InRange(address, start, stop))
}

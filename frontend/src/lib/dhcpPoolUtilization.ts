import { ipv4RangeSize, isIpv4InRange } from './ipv4'
import type { DhcpNetwork, DhcpSubnetValues } from './serviceDhcpServerForm'
import type { DHCPLease } from './vyosApi'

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
  return { size, leased, usagePercent: size > 0 ? Math.min(100, Math.round((leased / size) * 100)) : 0 }
}

/** Whether the server could also give `address` to another device. */
export function isAddressInDynamicRange(
  address: string,
  { ranges, excludes }: Pick<DhcpSubnetValues, 'ranges' | 'excludes'>,
): boolean {
  return !excludes.includes(address.trim()) && ranges.some(({ start, stop }) => isIpv4InRange(address, start, stop))
}

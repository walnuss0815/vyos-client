import { describe, expect, it } from 'vitest'
import { computeDhcpv6Utilization, computePoolUtilization, isAddressInDynamicRange } from './dhcpPoolUtilization'
import { BLANK_DHCP_NETWORK, BLANK_DHCP_SUBNET, blankDhcpRange, type DhcpNetwork } from './serviceDhcpServerForm'
import {
  BLANK_DHCPV6_NETWORK,
  BLANK_DHCPV6_SUBNET,
  blankDhcpv6Range,
  type Dhcpv6Network,
} from './serviceDhcpv6ServerForm'
import type { DHCPLease, Dhcpv6Lease } from './vyosApi'

const network = (...ranges: [start: string, stop: string][]): DhcpNetwork => ({
  ...BLANK_DHCP_NETWORK,
  name: 'LAN',
  subnets: ranges.map(([start, stop], i) => ({
    ...BLANK_DHCP_SUBNET,
    name: `192.0.${i}.0/24`,
    ranges: [{ ...blankDhcpRange([]), start, stop }],
  })),
})
const leases = (...pools: string[]) => pools.map((pool) => ({ pool }) as DHCPLease)

describe('computePoolUtilization', () => {
  it('adds up all ranges, and counts only the leases of the network', () => {
    const lan = network(['192.0.0.50', '192.0.0.149'], ['192.0.1.1', '192.0.1.50'])
    expect(computePoolUtilization(lan, leases('LAN', 'WIFI', 'LAN'))).toEqual({ size: 150, leased: 2, usagePercent: 1 })
  })

  it('is empty without ranges, or with half of one', () => {
    expect(computePoolUtilization(network(), [])).toEqual({ size: 0, leased: 0, usagePercent: 0 })
    expect(computePoolUtilization(network(['192.0.0.50', '']), []).size).toBe(0)
  })

  it('is never above 100 %, also with leases from outside of the ranges', () => {
    const { leased, usagePercent } = computePoolUtilization(network(['192.0.0.1', '192.0.0.1']), leases('LAN', 'LAN'))
    expect([leased, usagePercent]).toEqual([2, 100])
  })
})

describe('computeDhcpv6Utilization', () => {
  const lan = (...ranges: [start: string, stop: string, prefix: string][]): Dhcpv6Network => ({
    ...BLANK_DHCPV6_NETWORK,
    name: 'LAN',
    subnets: [
      {
        ...BLANK_DHCPV6_SUBNET,
        name: '2001:db8::/64',
        ranges: ranges.map(([start, stop, prefix], i) => ({ ...blankDhcpv6Range([]), name: String(i), start, stop, prefix })),
      },
    ],
  })
  const lease = (pool: string, delegated = false) => ({ pool, delegated }) as Dhcpv6Lease

  it('counts addresses and delegated prefixes separately', () => {
    const network = lan(['2001:db8::100', '2001:db8::17f', ''], ['', '', '2001:db8::1000/121'])
    expect(
      computeDhcpv6Utilization(network, [lease('LAN'), lease('LAN', true), lease('LAN'), lease('LAN', true), lease('WIFI')]),
    ).toEqual({ size: 256, leased: 2, usagePercent: 1, prefixes: 2 })
  })

  it('knows huge ranges, and ignores half of one', () => {
    expect(computeDhcpv6Utilization(lan(['', '', '2001:db8::/64']), [lease('LAN')])).toMatchObject({ size: 2 ** 64, usagePercent: 0 })
    expect(computeDhcpv6Utilization(lan(['2001:db8::1', '', ''], ['', '', '2001:db8::']), []).size).toBe(0)
  })
})

it.each<[string, { start: string; stop: string }[], string[], boolean]>([
  ['192.0.2.75', [{ start: '192.0.2.50', stop: '192.0.2.100' }], [], true],
  ['192.0.2.200', [{ start: '192.0.2.50', stop: '192.0.2.100' }], [], false],
  ['192.0.2.75', [{ start: '192.0.2.50', stop: '192.0.2.100' }], ['192.0.2.75'], false],
  ['', [{ start: '192.0.2.50', stop: '192.0.2.100' }], [], false],
  ['192.0.2.75', [{ start: '192.0.2.50', stop: '' }], [], false],
  ['192.0.2.75', [], [], false],
])('tells whether %s is in %o except %o: %s', (address, ranges, excludes, expected) => {
  expect(isAddressInDynamicRange(address, { ranges, excludes })).toBe(expected)
})

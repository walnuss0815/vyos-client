import { expect, it } from 'vitest'
import { canReserve, reservationFor, reservationOfLease, subnetOfLease } from './dhcpv6Leases'
import { BLANK_DHCPV6_SUBNET, blankDhcpv6Delegation, blankDhcpv6Reservation } from './serviceDhcpv6ServerForm'
import type { Dhcpv6Lease } from './vyosApi'

const lease = (address: string, more: Partial<Dhcpv6Lease> = {}): Dhcpv6Lease => ({
  address,
  delegated: address.includes('/'),
  pool: 'LAN',
  hostname: '',
  device: '02:00:00:00:00:01',
  duid: '00:03:00:01:02:00:00:00:00:01',
  state: 'active',
  remaining: '',
  ...more,
})
const subnet = (network: string, name: string, prefix = '') => ({
  ...BLANK_DHCPV6_SUBNET,
  network,
  name,
  delegations: prefix ? [{ ...blankDhcpv6Delegation(), prefix, prefixLength: '48' }] : [],
})
const SUBNETS = [subnet('OLD', '2001:db8:1::/64'), subnet('LAN', '2001:db8:2::/64', '2001:db8:9::'), subnet('LAN', '2001:db8:1::/64')]

it('finds the subnet of an address and of a delegated prefix', () => {
  expect(subnetOfLease(lease('2001:db8:1::5'), SUBNETS)).toBe(SUBNETS[2])
  expect(subnetOfLease(lease('2001:db8:9:100::/56'), SUBNETS)).toBe(SUBNETS[1])
  expect(subnetOfLease(lease('2001:db8:7::/56'), SUBNETS)).toBeUndefined()
})

it('finds the one reservation of a device by its DUID or MAC address', () => {
  const placed = { ...blankDhcpv6Reservation(), network: 'LAN', subnet: '2001:db8:1::/64' }
  const nas = { ...placed, name: 'nas', duid: '00:03:00:01:02:00:00:00:00:01', addresses: ['2001:DB8:1:0::5'] }
  expect(reservationOfLease(lease('2001:db8:1::5'), [nas])).toEqual({ reservation: nas, isStatic: true })
  expect(reservationOfLease(lease('2001:db8:9::/56'), [nas])).toEqual({ reservation: nas, isStatic: false })
  const byMac = { ...placed, name: 'nas', mac: '02:00:00:00:00:01', prefixes: ['2001:db8:9::/56'] }
  expect(reservationOfLease(lease('2001:db8:9::/56'), [byMac]).isStatic).toBe(true)
  expect(reservationOfLease(lease('2001:db8:9::/60'), [byMac]).isStatic).toBe(false)
  expect(reservationOfLease(lease('2001:db8:1::5', { pool: 'OLD' }), [nas]).reservation).toBeUndefined()
})

// Its form only accepts addresses of its own subnet.
it('goes by the subnet for addresses, and by the network for prefixes', () => {
  const other = { ...blankDhcpv6Reservation(), network: 'LAN', subnet: '2001:db8:2::/64', name: 'nas', duid: '00:03:00:01:02:00:00:00:00:01' }
  expect(reservationOfLease(lease('2001:db8:1::5'), [other]).reservation).toBeUndefined()
  expect(reservationOfLease(lease('2001:db8:9::/56'), [other]).reservation).toBe(other)
})

it('prefers a reservation that stays to one that is queued for deletion', () => {
  const placed = { ...blankDhcpv6Reservation(), network: 'LAN', subnet: '2001:db8:1::/64', duid: '00:03:00:01:02:00:00:00:00:01', addresses: ['2001:db8:1::5'] }
  const old = { ...placed, name: 'old', queued: 'deleted' as const }
  const fresh = { ...placed, name: 'new', queued: 'new' as const }
  expect(reservationOfLease(lease('2001:db8:1::5'), [old, fresh]).reservation).toBe(fresh)
  expect(reservationOfLease(lease('2001:db8:1::5'), [old]).reservation).toBe(old)
})

it('reserves by DUID, and adds to what the device already has', () => {
  const first = reservationFor(lease('2001:db8:1::5', { hostname: 'nas' }))
  expect(first).toMatchObject({ name: 'nas', duid: '00:03:00:01:02:00:00:00:00:01', mac: '', addresses: ['2001:db8:1::5'] })
  expect(reservationFor(lease('2001:db8:9::/56'), first)).toEqual({ ...first, prefixes: ['2001:db8:9::/56'] })
  expect(reservationFor(lease('2001:db8:1::5')).name).toBe('device-020000000001')
  expect([canReserve(lease('::1')), canReserve(lease('::1', { duid: '' })), canReserve(lease('::1', { duid: 'x' }))]).toEqual([true, false, false])
})

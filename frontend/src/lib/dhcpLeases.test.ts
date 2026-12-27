import { describe, expect, it } from 'vitest'
import {
  groupLeasesByPool,
  placedReservations,
  reservationFinder,
  suggestReservationName,
  type PlacedReservation,
} from './dhcpLeases'
import type { Queued } from './queuedRows'
import { blankDhcpReservation, parseDhcpNetworks } from './serviceDhcpServerForm'
import type { DHCPLease } from './vyosApi'

const lease = (overrides: Partial<DHCPLease> = {}): DHCPLease => ({
  ipAddress: '192.0.2.134',
  macAddress: '00:50:79:66:68:0a',
  state: 'active',
  leaseStart: '',
  leaseEnd: '',
  remaining: '',
  pool: 'LAN',
  hostname: '',
  origin: 'local',
  subnet: '192.0.2.0/24',
  ...overrides,
})

const reservation = (overrides: Partial<Queued<PlacedReservation>>): Queued<PlacedReservation> => ({
  ...blankDhcpReservation(),
  network: 'LAN',
  subnet: '192.0.2.0/24',
  ...overrides,
})

it.each([
  ['VPCS1', 'VPCS1'],
  ['pc.lan.example.com', 'pc.lan.example.com'],
  ['', 'device-00507966680a'],
  ['-', 'device-00507966680a'],
  ['my printer', 'device-00507966680a'],
  // VyOS doesn't accept it in a host name.
  ['my_printer', 'device-00507966680a'],
])('suggests a name for the host name "%s"', (hostname, name) => {
  expect(suggestReservationName(lease({ hostname }))).toBe(name)
})

it('lists the reservations of all subnets with their place', () => {
  const mapping = { 'static-mapping': { pc: { mac: '00:50:79:66:68:0a' } } }
  const networks = parseDhcpNetworks({ 'shared-network-name': { LAN: { subnet: { '192.0.2.0/24': mapping } } } })
  expect(placedReservations(networks)).toEqual([reservation({ name: 'pc', mac: '00:50:79:66:68:0a' })])
})

describe('reservationFinder', () => {
  const find = reservationFinder([
    reservation({ name: 'pc', mac: '00:50:79:66:68:0A' }),
    reservation({ name: 'guest', mac: '00:50:79:66:68:0a', network: 'GUESTS' }),
    reservation({ name: 'by-duid', duid: '00:01' }),
  ])

  it('compares the MAC address in the same subnet, in any case', () => {
    expect(find(lease())?.name).toBe('pc')
    expect(find(lease({ pool: 'GUESTS' }))?.name).toBe('guest')
  })

  it.each([{ macAddress: '11:22:33:44:55:66' }, { macAddress: '' }, { subnet: undefined }, { pool: 'WIFI' }])(
    'finds nothing for %o',
    (overrides) => {
      expect(find(lease(overrides))).toBeUndefined()
    },
  )

  it('prefers a new reservation over a deleted one for the same device', () => {
    const rows = [
      reservation({ name: 'new', mac: '00:50:79:66:68:0a', queued: 'new' }),
      reservation({ name: 'old', mac: '00:50:79:66:68:0a', queued: 'deleted' }),
    ]
    expect(reservationFinder(rows)(lease())?.name).toBe('new')
    expect(reservationFinder(rows.reverse())(lease())?.name).toBe('new')
  })
})

it('groups the leases by network', () => {
  const [wifi, lan, unknown, dash] = ['WIFI', 'LAN', ' ', '-'].map((pool) => lease({ pool }))
  expect(groupLeasesByPool([wifi, lan, unknown, dash])).toEqual([
    { pool: 'LAN', leases: [lan] },
    { pool: 'Unknown network', leases: [unknown, dash] },
    { pool: 'WIFI', leases: [wifi] },
  ])
})

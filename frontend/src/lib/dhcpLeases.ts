import { domainError } from './fieldChecks'
import type { Queued } from './queuedRows'
import type { DhcpNetwork, DhcpReservation } from './serviceDhcpServerForm'
import type { DHCPLease } from './vyosApi'

/** A reservation with the place it is in. */
export interface PlacedReservation extends DhcpReservation {
  network: string
  subnet: string
}

export function placedReservations(networks: DhcpNetwork[]): PlacedReservation[] {
  return networks.flatMap((network) =>
    network.subnets.flatMap((subnet) =>
      subnet.reservations.map((reservation) => ({ ...reservation, network: network.name, subnet: subnet.name })),
    ),
  )
}

/** Finds the reservation of a lease. VyOS doesn't say which leases belong to
 * one, so this compares the MAC addresses within the subnet. There can be
 * thousands of leases, so the reservations are only read once. */
export function reservationFinder(reservations: Queued<PlacedReservation>[]) {
  const keyOf = (network: string, subnet: string, mac: string) => [network, subnet, mac.toLowerCase()].join(' ')
  // One that stays wins over one that is queued for deletion.
  const sorted = [...reservations].sort((a, b) => Number(b.queued === 'deleted') - Number(a.queued === 'deleted'))
  const index = new Map(sorted.filter(({ mac }) => mac).map((row) => [keyOf(row.network, row.subnet, row.mac), row]))
  return ({ pool, subnet = '', macAddress }: DHCPLease) => index.get(keyOf(pool, subnet, macAddress))
}

/** The device's own host name if VyOS accepts it, otherwise one made from its
 * MAC address. */
export function suggestReservationName({ hostname, macAddress }: DHCPLease): string {
  const name = hostname.trim()
  if (name && !domainError(name)) return name
  return `device-${macAddress.replace(/[^0-9a-f]/gi, '').toLowerCase()}`
}

export interface LeaseGroup {
  pool: string
  leases: DHCPLease[]
}

/** The leases of each pool, which is the name of a network. */
export function groupLeasesByPool(leases: DHCPLease[]): LeaseGroup[] {
  const groups = new Map<string, DHCPLease[]>()
  for (const lease of leases) {
    // VyOS writes a "-" if it doesn't know the network.
    const pool = lease.pool.trim().replace(/^-$/, '') || 'Unknown network'
    const group = groups.get(pool)
    if (group) group.push(lease)
    else groups.set(pool, [lease])
  }
  return [...groups].map(([pool, leases]) => ({ pool, leases })).sort((a, b) => a.pool.localeCompare(b.pool))
}

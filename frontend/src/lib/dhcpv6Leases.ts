import { suggestReservationName } from './dhcpLeases'
import { duidError } from './fieldChecks'
import { ipv6ToInt, isInIpv6Network } from './ipv6'
import type { Queued } from './queuedRows'
import { blankDhcpv6Reservation, type Dhcpv6Reservation, type Dhcpv6Subnet } from './serviceDhcpv6ServerForm'
import type { Dhcpv6Lease } from './vyosApi'

/** A part of the configuration with the place it is in. */
export type PlacedDhcpv6Subnet = Dhcpv6Subnet & { network: string }
export type PlacedDhcpv6Reservation = Dhcpv6Reservation & { network: string; subnet: string }

const start = (address: string) => address.split('/')[0]
const isSame = (a: string, b: string) =>
  ipv6ToInt(start(a)) === ipv6ToInt(start(b)) && a.split('/')[1] === b.split('/')[1]

/** The subnet that a lease is from. A delegated prefix is from one of the
 * prefixes of the subnet. */
export function subnetOfLease({ pool, address, delegated }: Dhcpv6Lease, subnets: PlacedDhcpv6Subnet[]) {
  return subnets.find(
    ({ network, name, delegations }) =>
      network === pool &&
      (delegated
        ? delegations.some(({ prefix, prefixLength }) => isInIpv6Network(start(address), `${prefix}/${prefixLength}`))
        : isInIpv6Network(address, name)),
  )
}

/** The reservation for the device of a lease, and whether it has the leased
 * address or prefix. VyOS accepts only one for each device in a subnet. */
export function reservationOfLease(lease: Dhcpv6Lease, reservations: Queued<PlacedDhcpv6Reservation>[]) {
  const own = reservations
    // The addresses of another subnet don't fit into it.
    .filter(({ network, subnet }) => network === lease.pool && (lease.delegated || isInIpv6Network(lease.address, subnet)))
    // One that stays wins over one that is queued for deletion.
    .sort((a, b) => Number(a.queued === 'deleted') - Number(b.queued === 'deleted'))
  const has = ({ addresses, prefixes }: Dhcpv6Reservation) =>
    (lease.delegated ? prefixes : addresses).some((value) => isSame(value, lease.address))
  const isDevice = ({ duid, mac }: Dhcpv6Reservation) =>
    (duid !== '' && duid.toLowerCase() === lease.duid.toLowerCase()) ||
    (mac !== '' && mac.toLowerCase() === lease.device.toLowerCase())
  const reservation = own.find((row) => isDevice(row) && has(row)) ?? own.find(isDevice)
  return { reservation, isStatic: reservation !== undefined && has(reservation) }
}

/** `before` is the reservation that the device already has. */
export function reservationFor(lease: Dhcpv6Lease, before?: Dhcpv6Reservation): Dhcpv6Reservation {
  const reservation = before ?? {
    ...blankDhcpv6Reservation(),
    name: suggestReservationName({ hostname: lease.hostname, macAddress: lease.device }),
    duid: lease.duid,
  }
  return lease.delegated
    ? { ...reservation, prefixes: [...reservation.prefixes, lease.address] }
    : { ...reservation, addresses: [...reservation.addresses, lease.address] }
}

/** Without its ID, the device can't be recognized. */
export const canReserve = ({ duid }: Dhcpv6Lease) => duid !== '' && !duidError(duid)

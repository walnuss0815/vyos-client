import { keptEntries } from './formFields'
import { isInIpv4Network } from './ipv4'
import { isInIpv6Network } from './ipv6'
import type { Queued } from './queuedRows'
import { isDefaultRoute } from './staticRouteForm'
import type { AccessAddresses } from './vyosApi'

const isInNetwork = (address: string, network: string) =>
  address.includes(':') ? isInIpv6Network(address, network) : isInIpv4Network(address, network)
const length = (network: string) => Number(network.trim().split('/')[1])

/** The destination of the route that will lead to the user's own device: the one
 * in use, or without it the next one of `routes` that stays. Empty if there
 * is none. */
export function clientRouteAfter(
  { client, clientRoute }: Pick<AccessAddresses, 'client' | 'clientRoute'>,
  routes: Queued<{ destination: string }>[],
): string {
  const kept = keptEntries(routes).map(({ destination }) => destination)
  const isDeleted = routes.some(({ destination }) => destination === clientRoute) && !kept.includes(clientRoute)
  if (clientRoute && !isDeleted) return clientRoute
  const next = kept
    .filter((network) => isInNetwork(client, network) && (!clientRoute || length(network) < length(clientRoute)))
    .sort((a, b) => length(b) - length(a))
  return next[0] ?? ''
}

/** Whether a route of the router itself leads to the user's own device, or
 * would do so. The default route has warnings of its own. */
export function carriesClient(
  destination: string,
  { client, clientRoute }: Pick<AccessAddresses, 'client' | 'clientRoute'>,
): boolean {
  if (isDefaultRoute(destination) || !isInNetwork(client, destination)) return false
  // The router uses the most specific route.
  return !clientRoute || length(destination) >= length(clientRoute)
}

/** What to ask if it isn't known whether the route leads to the user's device. */
export const ACCESS_UNKNOWN =
  'It is not known whether the router reaches your own device over this route. If it does, you can lose access to this app.'

/** What to ask before the route goes that the router uses for the user's device. Without `clientInterface`, the
 * device can also be in a VRF, where the router wasn't asked about it. */
export const accessDeleteWarning = ({ client, clientInterface }: Pick<AccessAddresses, 'client' | 'clientInterface'>) =>
  clientInterface
    ? `The router reaches your own device (${client}) over this route. Without it, you can lose access to this app.`
    : ACCESS_UNKNOWN

/** Whether the route to `destination` could lead to the user's device, although
 * that isn't known: some of the addresses are missing, or the route
 * `isElsewhere`, in a VRF or another table, where the router wasn't asked about
 * the device. A route that can't contain the address of the device is no
 * question. The default route has warnings of its own. */
export function mayCarryClient(
  destination: string,
  access: Pick<AccessAddresses, 'client' | 'clientInterface'> & { incomplete: boolean; isLoading: boolean },
  isElsewhere: boolean,
): boolean {
  const { client, clientInterface, incomplete, isLoading } = access
  const isUnknown = isElsewhere ? !clientInterface && !isLoading : incomplete
  return isUnknown && !isDefaultRoute(destination) && (!client || isInNetwork(client, destination))
}

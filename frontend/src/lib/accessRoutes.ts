import { isInIpv4Network } from './ipv4'
import { isInIpv6Network } from './ipv6'
import { isDefaultRoute } from './staticRouteForm'
import type { AccessAddresses } from './vyosApi'

/** Whether a route of the router itself leads to the user's own device, or
 * would do so. The default route has warnings of its own. */
export function carriesClient(
  destination: string,
  { client, clientRoute }: Pick<AccessAddresses, 'client' | 'clientRoute'>,
): boolean {
  const isInNetwork = client.includes(':') ? isInIpv6Network : isInIpv4Network
  const length = (network: string) => Number(network.trim().split('/')[1])
  if (isDefaultRoute(destination) || !isInNetwork(client, destination)) return false
  // The router uses the most specific route.
  return !clientRoute || length(destination) >= length(clientRoute)
}

export const accessDeleteWarning = (client: string) =>
  `The router reaches your own device (${client}) over this route. Without it, you can lose access to this app.`

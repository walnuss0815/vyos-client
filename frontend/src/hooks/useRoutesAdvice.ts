import { routesAdvice, staticRouteVrfs } from '../lib/bgpVrfRoutes'
import { parseVrfServices } from '../lib/vrfForm'
import { useBgpByVrf } from './useBgpByVrf'
import { useQueuedConfig } from './useQueuedConfig'
import { useServiceConfig } from './useServiceConfig'

/** What to add to a warning about lost routes of BGP, see routesAdvice. As long
 * as it isn't known whether they lead to this app, they could. */
export function useRoutesAdvice(root: string[]): string {
  const { committed, loaded } = useBgpByVrf()
  const service = useServiceConfig()
  const { bindToAll } = useQueuedConfig('vrf').node(parseVrfServices, ['vrf']).committed
  const protocols = useQueuedConfig('protocols').data?.data
  const isUnknown = !loaded || !service.loaded
  return routesAdvice(root, committed, isUnknown || bindToAll ? 'all' : [service.https.committed.vrf, ...staticRouteVrfs(protocols)])
}

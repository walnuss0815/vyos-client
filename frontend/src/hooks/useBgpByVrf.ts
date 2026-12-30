import { ROUTER_PROTOCOLS } from '../lib/bgpForm'
import { parseBgpByVrf } from '../lib/bgpVrfRoutes'
import { useQueuedConfig } from './useQueuedConfig'

/** The BGP of the router and of all VRFs, as it will be after the commit, and as
 * it is on the router now. */
export function useBgpByVrf() {
  const protocols = useQueuedConfig('protocols')
  const vrf = useQueuedConfig('vrf')
  return {
    bgps: parseBgpByVrf(
      protocols.node((tree) => ({ tree }), ROUTER_PROTOCOLS).tree,
      vrf.node((tree) => ({ tree }), ['vrf']).tree,
    ),
    committed: parseBgpByVrf(protocols.data?.data, vrf.data?.data),
    loaded: protocols.loaded && vrf.loaded,
    isError: (protocols.isError && !protocols.loaded) || (vrf.isError && !vrf.loaded),
  }
}

import type { OspfVersion } from '../lib/ospfForm'
import { getOspfNeighbors } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The live neighbors of one version of OSPF in the default VRF. */
export function useOspfNeighbors(version: OspfVersion, enabled = true) {
  return useLiveState({
    queryKey: ['ospf-neighbors', version],
    queryFn: () => getOspfNeighbors(version),
    enabled,
    select: (res) => res.neighbors,
  })
}

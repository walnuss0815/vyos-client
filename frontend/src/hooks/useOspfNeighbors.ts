import type { OspfVersion } from '../lib/ospfForm'
import { getOspfNeighbors } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The live neighbors of one version of OSPF in a VRF, or with '' those of the
 * router itself. */
export function useOspfNeighbors(version: OspfVersion, vrf = '', enabled = true) {
  return useLiveState({
    queryKey: ['ospf-neighbors', version, vrf],
    queryFn: () => getOspfNeighbors(version, vrf),
    enabled,
    select: (res) => res.neighbors,
  })
}

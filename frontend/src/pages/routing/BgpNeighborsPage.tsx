import BgpOtherNeighbors from '../../components/bgp/BgpOtherNeighbors'
import BgpPeerSection from '../../components/bgp/BgpPeerSection'
import LoadError from '../../components/LoadError'
import { useBgp, useBgpRoot } from '../../hooks/useBgp'
import { useBgpNeighborStates } from '../../hooks/useBgpNeighborStates'

export default function BgpNeighborsPage() {
  const root = useBgpRoot()
  const { bgp, neighbors, peerGroups } = useBgp(root)
  const states = useBgpNeighborStates(root)

  return (
    <>
      {states.isError && <LoadError>Failed to load the state of the neighbors.</LoadError>}
      <BgpPeerSection
        root={root}
        bgp={bgp}
        kind="neighbor"
        neighbors={neighbors}
        peerGroups={peerGroups}
        stateOf={states.stateOf}
      />
      {states.others.length > 0 && <BgpOtherNeighbors neighbors={states.others} />}
    </>
  )
}

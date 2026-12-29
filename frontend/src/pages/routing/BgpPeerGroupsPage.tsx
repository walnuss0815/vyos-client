import BgpPeerSection from '../../components/bgp/BgpPeerSection'
import { useBgp, useBgpRoot } from '../../hooks/useBgp'
import { bgpPath } from '../../lib/bgpForm'
import { parseBgpSettings } from '../../lib/bgpSettingsForm'

export default function BgpPeerGroupsPage() {
  const root = useBgpRoot()
  const { bgp, node, neighbors, peerGroups } = useBgp(root)
  const { listenRanges } = node(parseBgpSettings, bgpPath(root))

  return (
    <BgpPeerSection
      root={root}
      bgp={bgp}
      kind="peer-group"
      neighbors={neighbors}
      peerGroups={peerGroups}
      listenGroups={listenRanges.map(({ peerGroup }) => peerGroup)}
    />
  )
}

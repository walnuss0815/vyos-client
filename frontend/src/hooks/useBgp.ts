import { useOutletContext } from 'react-router-dom'
import { bgpPath, bgpPeerPath, parseBgp, parseBgpPeers, type BgpPeerKind } from '../lib/bgpForm'
import { useQueuedConfig } from './useQueuedConfig'

/** Where the routing protocols are that the pages of BGP show. */
export const useBgpRoot = () => useOutletContext<string[]>()

/** BGP as it will be after the commit. `root` is where its routing protocols
 * are, see ROUTER_PROTOCOLS. */
export function useBgp(root: string[]) {
  // Not only BGP: VyOS answers for an empty node as if there was none.
  const config = useQueuedConfig(root.join(' '))
  const peers = (kind: BgpPeerKind) =>
    config.rows(
      (protocols) => parseBgpPeers(protocols, kind),
      (peer) => bgpPeerPath(root, kind, peer.name),
    )

  return {
    ...config,
    bgp: config.node(parseBgp, bgpPath(root)),
    neighbors: peers('neighbor'),
    peerGroups: peers('peer-group'),
  }
}

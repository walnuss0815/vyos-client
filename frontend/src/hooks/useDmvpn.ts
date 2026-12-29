import { useQueryClient } from '@tanstack/react-query'
import {
  dmvpnPath,
  dmvpnTunnelPath,
  isEmptyDmvpn,
  parseDmvpnTunnels,
  parseProfiles,
  profilePath,
} from '../lib/dmvpnForm'
import { keptEntries } from '../lib/formFields'
import { parseInterfaces } from '../lib/interfaceParse'
import { tunnelFormat, tunnelPath } from '../lib/tunnelForm'
import { cryptoGroupPath, parseEspGroups, parseIkeGroups } from '../lib/vpnCryptoForm'
import { getDmvpnPeers } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'
import { useQueuedConfig } from './useQueuedConfig'

const queryKey = ['dmvpn-peers']

/** The DMVPN tunnels, the interfaces that they need, and what encrypts them. */
export function useDmvpn() {
  const protocols = useQueuedConfig('protocols')
  const interfaces = useQueuedConfig('interfaces')
  const vpn = useQueuedConfig('vpn')
  const configs = [protocols, interfaces, vpn]

  return {
    loaded: configs.every(({ loaded }) => loaded),
    isError: configs.some(({ isError }) => isError),
    tunnels: protocols.rows(parseDmvpnTunnels, ({ name }) => dmvpnTunnelPath(name)),
    isEmpty: protocols.node((tree) => ({ isEmpty: isEmptyDmvpn(tree) }), dmvpnPath()).isEmpty,
    /** All tunnel interfaces that will exist after the commit. */
    interfaces: keptEntries(
      interfaces.rows(
        (tree) => parseInterfaces(tree, 'tunnel', tunnelFormat.parse),
        ({ name }) => tunnelPath(name),
      ),
    ),
    profiles: vpn.rows(parseProfiles, ({ name }) => profilePath(name)),
    ikeGroups: keptEntries(vpn.rows(parseIkeGroups, ({ name }) => cryptoGroupPath('ike-group', name))),
    espGroups: keptEntries(vpn.rows(parseEspGroups, ({ name }) => cryptoGroupPath('esp-group', name))),
  }
}

/** The live state of the tunnels that are on the router. */
export function useDmvpnPeers() {
  const queryClient = useQueryClient()
  const protocols = useQueuedConfig('protocols').data?.data
  const interfaces = useQueuedConfig('interfaces').data?.data
  const isOff = (name: string) =>
    parseInterfaces(interfaces, 'tunnel', tunnelFormat.parse).every((iface) => iface.name !== name || iface.disabled)
  const active = parseDmvpnTunnels(protocols).filter(({ name }) => !isOff(name))
  const query = useLiveState({ queryKey, queryFn: getDmvpnPeers, enabled: active.length > 0 })
  // After a commit, the last answer doesn't fit the configuration yet.
  const isOutdated = query.isError || (query.isFetching && queryClient.getQueryState(queryKey)?.isInvalidated)

  return {
    query,
    /** The tunnel as it is on the router and its peers, if they are known. */
    stateOf(name: string) {
      const tunnel = active.find((other) => other.name === name)
      if (!tunnel || !query.data || isOutdated) return
      return { tunnel, peers: query.data.peers.filter((peer) => peer.interface === name) }
    },
  }
}

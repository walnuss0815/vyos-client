import { getVpnUsers, type VpnServerKind } from '../lib/vyosApi'
import { useRefetchInterval } from '../store/refreshSettings'
import { useLiveState } from './useLiveState'

/** The connected users of a remote access server. */
export function useVpnUsers(server: VpnServerKind, enabled: boolean) {
  const interval = useRefetchInterval()
  return useLiveState({
    queryKey: ['vpn-users', server],
    queryFn: () => getVpnUsers(server),
    enabled,
    // VyOS reads its whole configuration for the others, which takes seconds
    // on some releases.
    refetchInterval: server === 'ipsec' ? interval : interval && Math.max(interval, 30_000),
  })
}

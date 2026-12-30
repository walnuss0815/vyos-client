import { getDhcpClientLeases, getDHCPLeases, getDhcpv6Leases } from '../lib/vyosApi'
import { useRefetchInterval } from '../store/refreshSettings'
import { useLiveState } from './useLiveState'

/** VyOS needs up to 5 seconds for the leases on some releases. */
export const LEASES_REFRESH_SECONDS = 60

function useLeases<L>(queryKey: string[], load: () => Promise<{ leases: L[] }>, running: boolean) {
  return useLiveState({
    queryKey,
    queryFn: load,
    select: (res) => res.leases,
    enabled: running,
    refetchInterval: useRefetchInterval(LEASES_REFRESH_SECONDS * 1000),
    // The lists of networks and of leases share them.
    staleTime: LEASES_REFRESH_SECONDS * 1000,
  })
}

/** Live DHCP leases of the server in a VRF, or with '' of the router's own. Not
 * requested unless `running`: VyOS has none then. */
export function useDHCPLeases(running: boolean, vrf = '') {
  return useLeases(['dhcp-leases', vrf], () => getDHCPLeases(vrf), running)
}

/** Like useDHCPLeases, with the addresses and delegated prefixes of IPv6. */
export function useDhcpv6Leases(running: boolean, vrf = '') {
  return useLeases(['dhcpv6-leases', vrf], () => getDhcpv6Leases(vrf), running)
}

/** What the router itself has got from DHCP servers, for all interfaces. */
export function useDhcpClientLeases() {
  return useLeases(['dhcp-client-leases'], getDhcpClientLeases, true)
}

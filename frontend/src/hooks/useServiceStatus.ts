import { getDnsForwardingStatus, getDynamicDnsStatus, getLldpNeighbors, getNtpStatus } from '../lib/vyosApi'
import { useRefetchInterval } from '../store/refreshSettings'
import { useLiveState } from './useLiveState'

// VyOS reads its whole configuration for each of these, which takes seconds
// on some releases, and twice as long for NTP.
const REFRESH_MS = 30_000
const NTP_REFRESH_MS = 60_000

// All of them are only requested while the service is `enabled` on the router.

export function useNtpStatus(enabled: boolean) {
  return useLiveState({
    queryKey: ['ntp-status'],
    queryFn: getNtpStatus,
    enabled,
    refetchInterval: useRefetchInterval(NTP_REFRESH_MS),
    staleTime: NTP_REFRESH_MS,
  })
}

/** `hostNames` are those on the router. With others, the results before the
 * commit say nothing anymore. */
export function useDynamicDnsStatus(hostNames: string[]) {
  return useLiveState({
    queryKey: ['dynamic-dns-status', ...hostNames],
    queryFn: getDynamicDnsStatus,
    select: (res) => res.results,
    enabled: hostNames.length > 0,
    refetchInterval: useRefetchInterval(REFRESH_MS),
  })
}

export function useDnsForwardingStatus(enabled: boolean) {
  return useLiveState({
    queryKey: ['dns-forwarding-status'],
    queryFn: getDnsForwardingStatus,
    enabled,
    refetchInterval: useRefetchInterval(REFRESH_MS),
  })
}

export function useLldpNeighbors(enabled: boolean) {
  return useLiveState({
    queryKey: ['lldp-neighbors'],
    queryFn: getLldpNeighbors,
    select: (res) => res.neighbors,
    enabled,
    refetchInterval: useRefetchInterval(REFRESH_MS),
  })
}

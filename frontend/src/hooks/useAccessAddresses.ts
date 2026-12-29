import { getAccessAddresses } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The addresses that this app and the internet access depend on. Empty while
 * they aren't known. */
export function useAccessAddresses() {
  const { data } = useLiveState({
    queryKey: ['access-addresses'],
    queryFn: getAccessAddresses,
    refetchInterval: false,
  })
  return { client: data?.client ?? '', gateways: data?.gateways ?? [], host: window.location.hostname }
}

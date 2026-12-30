import { getAccessAddresses } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The addresses that this app and the internet access depend on. Empty while
 * they aren't known. Load them with the page: a form can be queued at once. */
export function useAccessAddresses() {
  const { data, isError } = useLiveState({
    queryKey: ['access-addresses'],
    queryFn: getAccessAddresses,
    refetchInterval: false,
  })
  return {
    client: data?.client ?? '',
    clientRoute: data?.clientRoute ?? '',
    clientGateways: data?.clientGateways ?? [],
    gateways: data?.gateways ?? [],
    host: window.location.hostname,
    /** Whether a part of them couldn't be loaded. */
    incomplete: isError || !!data?.incomplete,
  }
}

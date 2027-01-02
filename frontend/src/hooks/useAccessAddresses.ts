import { getAccessAddresses } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The addresses that this app and the internet access depend on. Empty while
 * they aren't known. Load them with the page: a form can be queued at once. */
export function useAccessAddresses() {
  const { data, isError, isPending, errorUpdateCount } = useLiveState({
    queryKey: ['access-addresses'],
    queryFn: getAccessAddresses,
    refetchInterval: false,
  })
  return {
    client: data?.client ?? '',
    clientRoute: data?.clientRoute ?? '',
    clientGateways: data?.clientGateways ?? [],
    gateways: data?.gateways ?? [],
    /** Whether they are loading for the first time. A new try after a failure is no loading: a question about them would close. */
    isLoading: isPending && errorUpdateCount === 0,
    host: window.location.hostname,
    /** Whether a part of them couldn't be loaded. */
    incomplete: isError || (!data && errorUpdateCount > 0) || !!data?.incomplete,
  }
}

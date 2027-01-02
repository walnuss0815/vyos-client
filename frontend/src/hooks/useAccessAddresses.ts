import { isLoopbackAddress } from '../lib/addressBar'
import { hasFailed, isFirstTry } from '../lib/queryState'
import { getAccessAddresses } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The addresses that this app and the internet access depend on, and how the
 * user is connected. Empty while they aren't known. Load them with the page: a
 * form can be queued at once. */
export function useAccessAddresses() {
  const query = useLiveState({ queryKey: ['access-addresses'], queryFn: getAccessAddresses, refetchInterval: false })
  const { data, isError } = query
  // Behind a proxy or a tunnel, the backend only sees the other end of that.
  const isOther = !!data && (!!data.proxied || !data.client || isLoopbackAddress(data.client))
  const own = isOther ? undefined : data
  return {
    /** The address of the user's own device, or empty if the app can't tell. */
    client: own?.client ?? '',
    clientRoute: own?.clientRoute ?? '',
    clientGateways: own?.clientGateways ?? [],
    /** The interface that the router reaches it through, only if that is certain. */
    clientInterface: own?.clientInterface,
    gateways: data?.gateways ?? [],
    appPort: data?.appPort,
    apiReach: data?.apiReach,
    apiPort: data?.apiPort,
    isLoading: isFirstTry(query),
    host: window.location.hostname,
    /** Whether a part of them isn't known, such as the own device. A question has to be general then. */
    incomplete: isError || hasFailed(query) || isOther || !!data?.incomplete,
  }
}

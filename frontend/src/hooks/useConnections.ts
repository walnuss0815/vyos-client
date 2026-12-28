import { asString, child } from '../lib/configTree'
import { getConnections } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'
import { useQueuedConfig } from './useQueuedConfig'

/** VyOS sets this at every start if the configuration has no other value. */
const DEFAULT_MAXIMUM = 262_144

/** How many connections the router tracks, and how many it can (`maximum`,
 * undefined until it is known). */
export function useConnections() {
  const query = useLiveState({ queryKey: ['connections'], queryFn: getConnections })
  const { data, loaded } = useQueuedConfig('system conntrack')
  const maximum = loaded ? Number(asString(child(data?.data, 'table-size')) ?? DEFAULT_MAXIMUM) : undefined
  return { ...query, maximum }
}

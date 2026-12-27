import { getInterfaceLinks } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** Link speed and duplex per Ethernet port, refreshed at the shared
 * refresh preference - deliberately never at the live-chart cadence,
 * since each refresh costs one router request per port. */
export function useInterfaceLinks() {
  return useLiveState({
    queryKey: ['interface-links'],
    queryFn: getInterfaceLinks,
    select: (res) => res.links,
  })
}

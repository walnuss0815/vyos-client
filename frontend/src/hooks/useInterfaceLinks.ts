import { useQuery } from '@tanstack/react-query'
import { getInterfaceLinks } from '../lib/vyosApi'
import { useRefetchInterval } from '../store/refreshSettings'

/** Link speed and duplex per Ethernet port, refreshed at the shared
 * refresh preference - deliberately never at the live-chart cadence,
 * since each refresh costs one router request per port. */
export function useInterfaceLinks() {
  return useQuery({
    queryKey: ['interface-links'],
    queryFn: getInterfaceLinks,
    select: (res) => res.links,
    refetchInterval: useRefetchInterval(),
  })
}

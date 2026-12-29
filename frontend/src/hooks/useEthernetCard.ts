import { getEthernetCard, type EthernetCard } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** What the network card of a port can do, or undefined as long as it isn't
 * known. It doesn't change by itself, only its speed can after a commit. */
export function useEthernetCard(name: string): EthernetCard | undefined {
  return useLiveState({
    queryKey: ['ethernet-card', name],
    queryFn: () => getEthernetCard(name),
    refetchInterval: false,
  }).data
}

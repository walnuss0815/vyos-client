import { getNeighbors } from '../lib/vyosApi'
import { useLiveState } from './useLiveState'

/** The devices that the router knows in its networks. */
export const useNeighbors = (family: 'ipv4' | 'ipv6') =>
  useLiveState({ queryKey: ['neighbors', family], queryFn: () => getNeighbors(family) })

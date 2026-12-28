import { bgpStatus } from '../../lib/routingNeighborState'
import type { BgpNeighborState as State } from '../../lib/vyosApi'
import NeighborBadge from '../routing/NeighborBadge'

/** The live state of a BGP neighbor. */
export default function BgpNeighborState({ neighbor }: { neighbor: State }) {
  const { state, upFor, lastReset } = neighbor
  const status = bgpStatus(neighbor)
  if (status === 'shutDown') return <NeighborBadge label="Shut down" color="gray" />
  if (status === 'established') {
    return <NeighborBadge label="Established" color="green" details={upFor && `for ${upFor}`} />
  }
  const details = [state, lastReset && `last reset: ${lastReset}`].filter(Boolean).join(', ')
  return status === 'connecting' ? (
    <NeighborBadge label="Connecting" color="yellow" details={details} />
  ) : (
    <NeighborBadge label="Unknown" color="gray" details={details} />
  )
}

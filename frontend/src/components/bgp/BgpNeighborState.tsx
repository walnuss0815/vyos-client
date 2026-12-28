import type { BgpNeighborState as State } from '../../lib/vyosApi'
import NeighborBadge from '../routing/NeighborBadge'

const CONNECTING = ['Idle', 'Connect', 'Active', 'OpenSent', 'OpenConfirm']

/** The live state of a BGP neighbor. */
export default function BgpNeighborState({ neighbor }: { neighbor: State }) {
  const { state, shutDown, upFor, lastReset } = neighbor
  if (shutDown) return <NeighborBadge label="Shut down" color="gray" />
  if (state === 'Established') {
    return <NeighborBadge label="Established" color="green" details={upFor && `for ${upFor}`} />
  }
  const details = [state, lastReset && `last reset: ${lastReset}`].filter(Boolean).join(', ')
  return CONNECTING.includes(state) ? (
    <NeighborBadge label="Connecting" color="yellow" details={details} />
  ) : (
    <NeighborBadge label="Unknown" color="gray" details={details} />
  )
}

import { Badge, Text } from '@mantine/core'
import type { ContainerState } from '../../lib/vyosApi'

/** The live state of a container, from useContainerStates. */
export default function ContainerStateBadge({ state }: { state: ContainerState | 'missing' }) {
  if (state === 'missing') return <Badge color="red">Not running</Badge>

  const { label, color } = describe(state)
  const { upFor, restarts } = state
  const details = [
    upFor && `for ${upFor}`,
    restarts > 0 && `${restarts} ${restarts === 1 ? 'restart' : 'restarts'}`,
  ].filter(Boolean)

  return (
    <>
      <Badge color={color} miw="max-content">
        {label}
      </Badge>{' '}
      {details.length > 0 && (
        <Text span size="xs" c="dimmed">
          {details.join(', ')}
        </Text>
      )}
    </>
  )
}

function describe({ state, health, exitCode }: ContainerState) {
  if (state === 'running') {
    if (health === 'unhealthy') return { label: 'Unhealthy', color: 'red' }
    // Some releases of VyOS never get past this, although the container works.
    if (health === 'starting') return { label: 'Starting', color: 'gray' }
    return { label: health === 'healthy' ? 'Running, healthy' : 'Running', color: 'green' }
  }
  if (state === 'restarting') return { label: 'Restarting', color: 'yellow' }
  const label = state ? state[0].toUpperCase() + state.slice(1) : 'Unknown'
  return { label: exitCode === 0 ? label : `${label}, exit code ${exitCode}`, color: 'gray' }
}

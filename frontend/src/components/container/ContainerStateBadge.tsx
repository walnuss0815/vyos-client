import { Badge, Text } from '@mantine/core'
import { describeContainerState } from '../../lib/containerState'
import type { ContainerState } from '../../lib/vyosApi'

/** The live state of a container, from useContainerStates. */
export default function ContainerStateBadge({ state }: { state: ContainerState | 'missing' }) {
  const { label, color } = describeContainerState(state)
  if (state === 'missing') return <Badge color={color}>{label}</Badge>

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

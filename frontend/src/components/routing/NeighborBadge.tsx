import { Badge, Text } from '@mantine/core'
import type { ReactNode } from 'react'

interface NeighborBadgeProps {
  label: string
  color: string
  details?: ReactNode
}

/** The live state of a neighbor of a routing protocol. */
export default function NeighborBadge({ label, color, details }: NeighborBadgeProps) {
  return (
    <>
      <Badge color={color} miw="max-content">
        {label}
      </Badge>{' '}
      {details && (
        <Text span size="xs" c="dimmed">
          {details}
        </Text>
      )}
    </>
  )
}

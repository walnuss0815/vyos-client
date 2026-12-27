import { Badge } from '@mantine/core'
import type { QueuedStatus } from '../lib/queuedRows'

const LABELS = { new: 'New', changed: 'Changed', deleted: 'To be deleted', set: 'Set' }
const COLORS = { new: 'green', changed: 'yellow', deleted: 'red', set: 'gray' }

interface QueuedBadgeProps {
  kind: QueuedStatus | 'set'
  /** Another label than the usual one. */
  children?: string
}

/** Marks what a queued change does. */
export default function QueuedBadge({ kind, children }: QueuedBadgeProps) {
  return (
    <Badge color={COLORS[kind]} ff="text" className="shrink-0">
      {children ?? LABELS[kind]}
    </Badge>
  )
}

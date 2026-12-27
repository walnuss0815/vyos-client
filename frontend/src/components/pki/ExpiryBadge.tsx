import { Badge } from '@mantine/core'
import { useState } from 'react'
import type { PKIExpiryEntry } from '../../lib/vyosApi'

const EXPIRING_SOON_DAYS = 30
const MS_PER_DAY = 1000 * 60 * 60 * 24

/** When a certificate expires. Shows nothing if that isn't known: while it
 * loads, or if there is no readable certificate. */
export default function ExpiryBadge({ entry }: { entry: PKIExpiryEntry | undefined }) {
  // Rendering has to be pure, and days don't need a newer time.
  const [now] = useState(() => Date.now())

  if (!entry?.notAfter) return null

  const notAfter = new Date(entry.notAfter)
  const daysRemaining = Math.ceil((notAfter.getTime() - now) / MS_PER_DAY)
  const date = notAfter.toLocaleDateString()

  if (daysRemaining < 0) return <Badge color="red">Expired {date}</Badge>
  if (daysRemaining <= EXPIRING_SOON_DAYS) {
    return (
      <Badge color="yellow">
        In {daysRemaining} {daysRemaining === 1 ? 'day' : 'days'} ({date})
      </Badge>
    )
  }
  return date
}

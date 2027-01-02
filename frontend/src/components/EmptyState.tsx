import { Paper, Stack } from '@mantine/core'
import type { ReactNode } from 'react'

interface EmptyStateProps {
  /** Such as "No route maps yet.", or what has to be switched on first, with a
   * link to it. */
  children: ReactNode
  /** The button that adds the first entry. */
  action?: ReactNode
}

/** Shown where there is nothing to show. An empty DataTable looks the same. */
export default function EmptyState({ children, action }: EmptyStateProps) {
  return (
    <Paper withBorder p="lg" ta="center" c="dimmed" fz="sm">
      <Stack align="center" gap="sm">
        <div>{children}</div>
        {action}
      </Stack>
    </Paper>
  )
}

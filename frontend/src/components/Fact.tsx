import { Text } from '@mantine/core'
import type { ReactNode } from 'react'

interface FactProps {
  label: string
  /** Where the value comes from. */
  query: { data: unknown; isError: boolean }
  value: ReactNode
  detail?: ReactNode
  className?: string
}

/** A label with its value, inside a `dl`. */
export default function Fact({ label, query, value, detail, className }: FactProps) {
  return (
    <div className={className} style={{ overflowWrap: 'anywhere' }}>
      <Text component="dt" size="xs" c="dimmed">
        {label}
      </Text>
      <Text component="dd" size="sm" fw={500}>
        {query.data !== undefined ? value : query.isError ? '—' : '…'}
      </Text>
      {detail && (
        <Text component="dd" size="xs" c="dimmed">
          {detail}
        </Text>
      )}
    </div>
  )
}

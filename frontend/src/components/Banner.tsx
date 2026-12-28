import { Text, UnstyledButton } from '@mantine/core'
import type { ReactNode } from 'react'

const COLORS = {
  red: 'border-danger-500/40 bg-danger-500/10',
  yellow: 'border-warning-500/40 bg-warning-500/10',
}

interface BannerProps {
  color: keyof typeof COLORS
  /** The line that is always shown. */
  title: string
  expanded: boolean
  onToggle: () => void
  /** The items of the list below, each in a `li`. */
  children: ReactNode
}

/** A bar above every page. It opens to a list. */
export default function Banner({ color, title, expanded, onToggle, children }: BannerProps) {
  return (
    <div className={`shrink-0 border-b ${COLORS[color]}`}>
      <div className="px-6 py-2">
        <UnstyledButton
          onClick={onToggle}
          aria-expanded={expanded}
          fz="sm"
          fw={500}
          c={color}
          className="flex w-full items-center justify-between gap-2"
        >
          <span>{title}</span>
          <Text span inherit fz="xs">
            {expanded ? 'Hide' : 'Show'}
          </Text>
        </UnstyledButton>
        {expanded && (
          // Safari ignores lists without bullets unless they have the role.
          <ul role="list" className="mt-2 max-h-[30dvh] space-y-1 overflow-y-auto text-xs">
            {children}
          </ul>
        )}
      </div>
    </div>
  )
}

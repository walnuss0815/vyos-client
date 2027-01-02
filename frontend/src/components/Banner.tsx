import { Text, UnstyledButton } from '@mantine/core'
import IconAlertTriangle from '@tabler/icons-react/icons/IconAlertTriangle'
import type { ReactNode } from 'react'

const COLORS = {
  red: 'border-danger-500/40 bg-danger-500/10',
  yellow: 'border-warning-500/40 bg-warning-500/10',
}

/** The usual colors have too little contrast on the background of the bar in light mode. */
const TEXT_COLORS = {
  red: 'light-dark(var(--mantine-color-red-7), var(--mantine-color-red-text))',
  yellow: 'light-dark(var(--mantine-color-yellow-7), var(--mantine-color-yellow-text))',
}

const ICON_COLORS = { red: 'text-danger-500', yellow: 'text-warning-500' }

interface BannerProps {
  color: keyof typeof COLORS
  /** The line that is always shown. */
  title: string
  expanded: boolean
  onToggle: () => void
  /** The BannerItems of the list below. Their links close it, because it
   * covers much of the page on a phone. */
  children: ReactNode
}

/** A bar below every page. It opens to a list. */
export default function Banner({ color, title, expanded, onToggle, children }: BannerProps) {
  return (
    <div className={`shrink-0 border-t ${COLORS[color]}`}>
      <div className="px-6 py-2">
        <UnstyledButton
          onClick={onToggle}
          aria-expanded={expanded}
          fz="sm"
          fw={500}
          c={TEXT_COLORS[color]}
          className="flex w-full items-center justify-between gap-2"
        >
          <span>{title}</span>
          <Text span inherit fz="xs">
            {expanded ? 'Hide' : 'Show'}
          </Text>
        </UnstyledButton>
        {expanded && (
          // Safari ignores lists without bullets unless they have the role.
          <ul role="list" className="mt-2 max-h-[30dvh] space-y-1 overflow-y-auto">
            {children}
          </ul>
        )}
      </div>
    </div>
  )
}

export function BannerItem({ severity, children }: { severity: keyof typeof ICON_COLORS; children: ReactNode }) {
  return (
    <li className="flex gap-2">
      <IconAlertTriangle aria-hidden size={16} className={`mt-0.5 shrink-0 ${ICON_COLORS[severity]}`} />
      <Text size="sm" component="span" style={{ overflowWrap: 'anywhere' }}>
        {children}
      </Text>
    </li>
  )
}

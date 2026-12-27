import { Group, Title } from '@mantine/core'
import { useId, type ReactNode } from 'react'
import InfoTooltip from './InfoTooltip'

interface SectionProps {
  title: string
  /** Only for what isn't obvious from the title. */
  help?: string
  /** The section's own add button. */
  action?: ReactNode
  children: ReactNode
}

/** A part of a page with several lists or forms. */
export default function Section({ title, help, action, children }: SectionProps) {
  const id = useId()

  return (
    <section aria-labelledby={id} className="mb-6">
      <Group justify="space-between" wrap="nowrap" mb="xs" mih={30}>
        <Group gap={6} wrap="nowrap">
          <Title order={2} size="h5" id={id}>
            {title}
          </Title>
          {help && <InfoTooltip text={help} />}
        </Group>
        {action && <div className="shrink-0">{action}</div>}
      </Group>
      {children}
    </section>
  )
}

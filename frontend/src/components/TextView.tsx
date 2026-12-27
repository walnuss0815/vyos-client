import { Code, type CodeProps } from '@mantine/core'
import type { Ref } from 'react'

interface TextViewProps extends CodeProps {
  /** What the text is, for screen readers. */
  label: string
  ref?: Ref<HTMLPreElement>
}

/** A long text from the router, such as a log, that scrolls on its own. */
export default function TextView({ label, ref, style, ...props }: TextViewProps) {
  return (
    <Code
      block
      ref={ref as Ref<HTMLElement>}
      role="region"
      aria-label={label}
      // To scroll it with the keyboard.
      tabIndex={0}
      bg="var(--mantine-color-body)"
      bd="1px solid var(--mantine-color-default-border)"
      style={[{ overflow: 'auto' }, style]}
      {...props}
    />
  )
}

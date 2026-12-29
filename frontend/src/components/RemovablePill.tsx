import { Pill, type PillProps } from '@mantine/core'
import type { RefObject } from 'react'

interface RemovablePillProps extends Pick<PillProps, 'onRemove' | 'disabled' | 'c'> {
  /** What it shows, also in the name of its button. */
  text: string
  /** The field that gets the focus when the keyboard removes the pill. */
  input: RefObject<HTMLInputElement | null>
}

/** One of the values of a field, with a button to remove it. */
export default function RemovablePill({ text, input, disabled, ...props }: RemovablePillProps) {
  return (
    <Pill
      {...props}
      withRemoveButton={!disabled}
      fz="xs"
      bg="var(--mantine-color-gray-light)"
      removeButtonProps={{
        tabIndex: 0,
        'aria-hidden': false,
        'aria-label': `Remove ${text}`,
        // With the keyboard, the focus would be lost with the button.
        onClick: (e) => e.detail === 0 && input.current?.focus(),
      }}
    >
      {text}
    </Pill>
  )
}

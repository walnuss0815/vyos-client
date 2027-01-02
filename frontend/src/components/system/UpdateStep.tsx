import { Paper, Stack, Title } from '@mantine/core'
import { useEffect, useRef, type ReactNode } from 'react'

const STEPS = ['Check', 'Prepare', 'Install', 'Restart', 'Result']

interface UpdateStepProps {
  number: 1 | 2 | 3 | 4 | 5
  /** Whether another step was there before: the button that had the focus is gone. */
  takesFocus: boolean
  children: ReactNode
}

/** One step of an update of VyOS. Render it with a `key`. */
export default function UpdateStep({ number, takesFocus, children }: UpdateStepProps) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // Not if the user is somewhere else on the page. A dialog that closes leaves
    // the focus on the whole content.
    const isLost = document.activeElement === document.body || document.activeElement?.id === 'content'
    if (takesFocus && isLost) title.current?.focus()
  }, [takesFocus])

  return (
    <Paper withBorder p="md" className="max-w-form">
      <Stack gap="sm">
        <Title order={3} size="h6" ref={title} tabIndex={-1} className="outline-none">
          Step {number} of 5: {STEPS[number - 1]}
        </Title>
        {children}
      </Stack>
    </Paper>
  )
}

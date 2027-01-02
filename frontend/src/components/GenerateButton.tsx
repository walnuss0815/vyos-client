import { Button, Group, Text } from '@mantine/core'
import { useRef, useState } from 'react'
import BusyButton from './BusyButton'

interface GenerateButtonProps {
  /** What it creates, such as the label of the field. */
  target: string
  /** Whether there is one already, on the router or in the field: then it takes a
   * second click. */
  exists: boolean
  loading?: boolean
  disabled?: boolean
  onGenerate: () => void
}

/** The button below a field that creates a random value for it. */
export default function GenerateButton({ target, exists, loading, disabled, onGenerate }: GenerateButtonProps) {
  const [asking, setAsking] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  function replace() {
    setAsking(false)
    button.current?.focus()
    onGenerate()
  }

  return (
    <Group gap="xs" mt={4}>
      <BusyButton
        ref={button}
        variant="default"
        size="compact-xs"
        aria-label={`Generate ${target}`}
        loading={loading}
        disabled={disabled}
        onClick={() => (exists ? setAsking(!asking) : onGenerate())}
      >
        Generate
      </BusyButton>
      {/* Not in the place of the first button, because of double clicks. */}
      {exists && asking && !disabled && (
        <>
          <Text size="xs" role="alert">
            There is one already. Everything that uses it needs the new one too.
          </Text>
          <Button variant="default" size="compact-xs" aria-label={`Replace ${target}`} onClick={replace}>
            Replace it
          </Button>
        </>
      )}
    </Group>
  )
}

import { Alert, Button, Text } from '@mantine/core'
import { useClipboard } from '@mantine/hooks'

interface ShownOnceProps {
  /** What it is, such as the label of the field. */
  target: string
  text: string
}

/** A new key that the other side needs too, for as long as its form is open. */
export default function ShownOnce({ target, text }: ShownOnceProps) {
  const clipboard = useClipboard()
  return (
    <Alert color="yellow" py="xs" mt="xs" role="status">
      <Text size="xs">
        Copy it now for the other side. This form shows it only now. After the commit, you can reveal it in the Config
        Tree with your password.
      </Text>
      <Text size="xs" ff="monospace" my={4} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {text}
      </Text>
      <Button variant="default" size="compact-xs" aria-label={`Copy ${target}`} onClick={() => clipboard.copy(text)}>
        {clipboard.error ? 'Copying failed' : clipboard.copied ? 'Copied' : 'Copy'}
      </Button>
    </Alert>
  )
}

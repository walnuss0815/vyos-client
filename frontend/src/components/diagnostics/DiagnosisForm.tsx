import { Alert, Button, Group, Paper, Stack, Text } from '@mantine/core'
import type { ReactNode } from 'react'

interface DiagnosisFormProps {
  /** The fields, if there are any. */
  children?: ReactNode
  onSubmit: (e: React.SubmitEvent<HTMLFormElement>) => void
  /** The button, such as "Ping". */
  label: string
  running: boolean
  /** Shown meanwhile: what it waits for and how long that can take. */
  runningText: string
  error?: string
}

/** The fields, button and state of a tool that runs on request. */
export default function DiagnosisForm({ children, onSubmit, label, running, runningText, error }: DiagnosisFormProps) {
  return (
    <Stack gap="md" mb="md">
      <Paper withBorder p="md" component="form" noValidate onSubmit={onSubmit}>
        <Group align="flex-start" gap="sm">
          {children}
          <Button type="submit" loading={running} mt={children ? { base: 0, xs: 24 } : 0}>
            {error && !running ? 'Try again' : label}
          </Button>
        </Group>
        <div role="status">
          {running && (
            <Text size="sm" c="dimmed" mt="sm">
              {runningText}
            </Text>
          )}
        </div>
      </Paper>
      {error && !running && <Alert color="red">{error}</Alert>}
    </Stack>
  )
}

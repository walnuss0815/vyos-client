import { Alert, Button, Group, Loader, Stack, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useWaitUntil } from '../../hooks/useWaitUntil'
import { ApiError, isLostAnswer } from '../../lib/api'
import { reloadPage } from '../../lib/reloadPage'
import { imagesAfterRestart, RESTART_LIMIT_MS, showRestartResult } from '../../lib/vyosRestart'
import type { VyosRestart } from '../../store/vyosUpdate'

/** A router that answers all the time for so long hardly restarts anymore. */
const REFUSED_AFTER_MS = 60_000

interface UpdateWaitingProps {
  restart: VyosRestart
  /** Tells that the router goes on running without a restart. */
  onRefused: () => void
}

/** Waits until the router has restarted, no matter which version it runs then. */
export default function UpdateWaiting({ restart, onRefused }: UpdateWaitingProps) {
  const queryClient = useQueryClient()
  const [attempt, setAttempt] = useState(0)
  const [problem, setProblem] = useState<string>()

  useWaitUntil(`${restart.since} ${attempt}`, {
    giveUpAfterMs: RESTART_LIMIT_MS,
    check: async () => {
      const list = await imagesAfterRestart(restart)
      if (list) return list
      return Date.now() - restart.since > REFUSED_AFTER_MS ? 'refused' : undefined
    },
    onDone: (result) => {
      if (result === 'refused') {
        void queryClient.invalidateQueries()
        onRefused()
      } else showRestartResult(queryClient, restart, result)
    },
    onTooLate: (error) =>
      setProblem(
        isLostAnswer(error)
          ? `The router doesn't answer. Look at its console: there, you can choose ${restart.from} at the start.`
          : `The app answers, but not VyOS: ${(error as ApiError).message}`,
      ),
  })

  if (problem) {
    return (
      <Alert color="red">
        <Stack gap="xs" align="flex-start">
          {problem}
          <Button
            variant="default"
            onClick={() => {
              setProblem(undefined)
              setAttempt(attempt + 1)
            }}
          >
            Look again
          </Button>
        </Stack>
      </Alert>
    )
  }

  return (
    <Group gap="sm" wrap="nowrap" align="flex-start">
      <Loader size="sm" />
      <Stack gap="xs" align="flex-start">
        <Text size="sm" fw={500} role="status">
          Waiting for the router to start {restart.to}
        </Text>
        <Text size="sm">
          This page continues by itself. The router needs a few minutes, and longer if VyOS has to go back to{' '}
          {restart.undoes ? 'the other version' : restart.from}.
        </Text>
        <Text size="sm">
          If the router is up again and this stays, your browser may have to accept its certificate again: reload the
          page.
        </Text>
        <Button variant="default" onClick={reloadPage}>
          Reload the page
        </Button>
      </Stack>
    </Group>
  )
}

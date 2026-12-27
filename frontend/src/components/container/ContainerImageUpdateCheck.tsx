import { Alert, Button, Code, Group, Paper, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { usePullContainerImage } from '../../hooks/useContainerImages'
import { containerNamePath } from '../../lib/containerParse'
import type { QueuedStatus } from '../../lib/queuedRows'
import { checkContainerImageUpdate } from '../../lib/vyosApi'
import { useContainerImageUpdateChecksStore } from '../../store/containerImageUpdateChecks'
import { pendingValue, queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import InstantAction from '../InstantAction'

interface ContainerImageUpdateCheckProps {
  /** The container as it will be after the commit. */
  container: { name: string; image?: string; queued?: QueuedStatus }
  /** Whether this app runs in it. */
  isOwn: boolean
}

/** Looks for a newer version of a container's image, only on request: it
 * asks the image's registry, see docs/architecture.md. The last result is
 * remembered in the browser, for as long as the image is the same. */
export default function ContainerImageUpdateCheck({ container, isOwn }: ContainerImageUpdateCheckProps) {
  const { name, image = '', queued } = container
  const imagePath = containerNamePath(name, 'image')
  const cached = useContainerImageUpdateChecksStore((s) => s.checks[name])
  const setCheck = useContainerImageUpdateChecksStore((s) => s.setCheck)
  const isImageQueued = usePendingChangesStore((s) => queued === 'changed' && pendingValue(s.changes, imagePath) === image)
  const pullImage = usePullContainerImage()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string>()

  const check = cached?.image === image ? cached : undefined
  const result = check?.result

  async function lookUp() {
    setChecking(true)
    setError(undefined)
    try {
      setCheck(name, image, await checkContainerImageUpdate(image))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to check for updates.')
    } finally {
      setChecking(false)
    }
  }

  async function upgrade(newImage: string) {
    await pullImage(newImage)
    queueChanges([{ op: 'set', path: imagePath, value: newImage }], {
      kind: 'changed',
      text: `container ${name}: image ${newImage}`,
    })
  }

  function describeResult() {
    if (!result) return 'Not checked for a newer version yet.'
    if (!result.enabled) {
      return (
        <>
          Update checks are off. To use them, start this app with <Code>CONTAINER_UPDATE_CHECKS_ENABLED=true</Code>.
        </>
      )
    }
    if (!result.recognized) {
      return (
        <>
          <Code>{result.currentTag}</Code> is not a version number, so there is nothing to compare.
        </>
      )
    }
    if (!result.updateAvailable) return 'Up to date, there is no newer version.'
    return (
      <>
        Update available: <Code>{result.latestTag}</Code>
      </>
    )
  }

  return (
    <Paper withBorder p="sm" mb="md">
      <Stack gap="xs">
        <Group justify="space-between">
          <div className="min-w-0">
            <Text size="sm" ff="monospace" style={{ overflowWrap: 'anywhere' }}>
              {image}
            </Text>
            <Text size="xs" c="dimmed">
              {describeResult()}
              {check && ` Checked at ${new Date(check.checkedAt).toLocaleString()}.`}
            </Text>
          </div>
          <Group gap="xs">
            <Button variant="default" loading={checking} onClick={() => void lookUp()}>
              {result ? 'Check again' : 'Check for update'}
            </Button>
            {result?.enabled && result.recognized && result.updateAvailable && (
              <InstantAction
                title={`Upgrade ${name} to ${result.latestTag}?`}
                confirmLabel="Pull and queue"
                run={() => upgrade(result.newImageRef)}
                trigger={(props) => <Button {...props}>Upgrade to {result.latestTag}</Button>}
              >
                <Stack gap="xs">
                  <span>
                    The image {result.newImageRef} is pulled now. That can take several minutes, without showing any
                    progress. The change of the container is then queued, and restarts it when you commit.
                  </span>
                  {result.majorUpdate && (
                    <Alert color="yellow" py="xs">
                      This is a new major version. Read its upgrade notes first.
                    </Alert>
                  )}
                </Stack>
              </InstantAction>
            )}
          </Group>
        </Group>
        {result?.majorUpdate && (
          <Text size="xs" c="var(--mantine-color-yellow-light-color)">
            This is a new major version. Read its upgrade notes first.
          </Text>
        )}
        {error && (
          <Alert color="red" py="xs">
            {error}
          </Alert>
        )}
        {isImageQueued && (
          <Alert color="yellow" py="xs">
            This image is queued. The container restarts with it when you commit.
            {!isOwn && ' With Safe apply, the router goes back to the old one unless you keep the change in time.'}
          </Alert>
        )}
      </Stack>
    </Paper>
  )
}

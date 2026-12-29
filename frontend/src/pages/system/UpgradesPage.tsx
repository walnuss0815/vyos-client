import { Alert, Anchor, Button, Group, Paper, Stack, Text, Title, Typography } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type ComponentPropsWithoutRef } from 'react'
import ReactMarkdown, { type ExtraProps } from 'react-markdown'
import InstantAction from '../../components/InstantAction'
import LoadState from '../../components/LoadState'
import { useSelfUpgrade } from '../../hooks/useSelfUpgrade'
import { useUndoNotice } from '../../hooks/useUndoNotice'
import { containerNamePath } from '../../lib/containerParse'
import { getSelfUpgradeStatus, pullContainerImage, type SelfUpgradeStatus } from '../../lib/vyosApi'
import { hasPendingSet, queueChanges, usePendingChangesStore } from '../../store/pendingChanges'

// react-markdown passes each element its syntax tree node as `node`, which
// must not end up on the page.
const ReleaseHeading = ({ node: _node, ...props }: ComponentPropsWithoutRef<'h3'> & ExtraProps) => (
  <Title order={3} fz="sm" mt="md" mb={4} {...props} />
)
const markdownComponents = {
  h1: ReleaseHeading,
  h2: ReleaseHeading,
  h3: ReleaseHeading,
  a: ({ node: _node, ...props }: ComponentPropsWithoutRef<'a'> & ExtraProps) => (
    <a target="_blank" rel="noreferrer" {...props} />
  ),
}

/** Checks for releases of this app. An upgrade downloads the image and then
 * queues the change of the container, see docs/architecture.md. */
export default function UpgradesPage() {
  const { data: status, isError } = useSelfUpgrade()

  return (
    <LoadState loaded={status !== undefined} isError={isError} error="Failed to check for updates.">
      {status?.enabled && <Releases status={status} />}
    </LoadState>
  )
}

function Releases({ status }: { status: SelfUpgradeStatus }) {
  const queryClient = useQueryClient()
  const undoNotice = useUndoNotice()
  const imagePath = containerNamePath(status.containerName, 'image')
  const isQueued = usePendingChangesStore((s) => hasPendingSet(s.changes, imagePath))
  const certificatePath = status.certificateToKeep && ['pki', 'certificate', status.certificateToKeep]
  const keepsCertificate = usePendingChangesStore((s) => !!certificatePath && hasPendingSet(s.changes, certificatePath))
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string>()

  async function upgradeTo(version: string) {
    const image = `${status.imageRepo}:${version}`
    await pullContainerImage(image)
    queueChanges([{ op: 'set', path: imagePath, value: image }], {
      kind: 'changed',
      text: `container ${status.containerName}: upgrade to ${version}`,
    })
    if (certificatePath && !hasPendingSet(usePendingChangesStore.getState().changes, certificatePath)) {
      // An entry of its own in the commit bar, so that it can be discarded.
      await Promise.resolve()
      queueChanges([{ op: 'set', path: certificatePath }], {
        kind: 'new',
        text: `certificate ${status.certificateToKeep}: keep this app's current certificate`,
      })
    }
  }

  // The backend keeps its answer for a while, so refetching isn't enough.
  async function refresh() {
    setRefreshing(true)
    setRefreshError(undefined)
    try {
      queryClient.setQueryData(['self-upgrade'], await getSelfUpgradeStatus(true))
    } catch (err) {
      setRefreshError(err instanceof Error ? err.message : 'Failed to check for updates.')
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <Stack gap="md">
      <Paper withBorder p="md">
        <Group justify="space-between">
          <div>
            <Text size="sm">
              Current version:{' '}
              <Text span inherit fw={600} ff="monospace">
                {status.currentVersion || 'unknown'}
              </Text>
            </Text>
            {status.latestVersion && (
              <Text size="sm" c="dimmed">
                Latest release:{' '}
                <Text span inherit ff="monospace">
                  {status.latestVersion}
                </Text>
              </Text>
            )}
          </div>
          <Button variant="default" loading={refreshing} onClick={() => void refresh()}>
            Refresh
          </Button>
        </Group>
      </Paper>

      {refreshError && <Alert color="red">{refreshError}</Alert>}
      {!status.currentVersionRecognized && (
        <Alert color="gray" py="xs">
          This isn't a released version, so it can't be compared with the releases.
        </Alert>
      )}
      {status.currentVersionRecognized && !status.updateAvailable && (
        <Alert color="green" py="xs">
          You're running the latest release.
        </Alert>
      )}
      {isQueued && (
        <Alert color="yellow" title="The upgrade is queued">
          <Stack gap="xs">
            <span>
              Commit it below. This app is not reachable while its container is replaced, and this page then continues by
              itself. If the new version doesn't start, you need the command line of VyOS to go back.
            </span>
            {keepsCertificate && (
              <span>
                It also adds this app's current certificate and its key to the PKI of VyOS, so that your browser doesn't
                have to accept a new one after every restart.
              </span>
            )}
            <span>
              Leave Safe apply off. It can't protect this commit, because only the new version can confirm it. If that
              takes longer than the countdown, even a working upgrade is undone. {undoNotice?.text}
            </span>
          </Stack>
        </Alert>
      )}

      {status.releases.map((release, index) => (
        <Paper key={release.htmlUrl || release.version} withBorder p="md" component="article">
          <Group justify="space-between">
            <Group gap="xs">
              <Title order={2} size="h5">
                {release.name || release.version}
              </Title>
              {release.publishedAt && (
                <Text size="xs" c="dimmed">
                  {new Date(release.publishedAt).toLocaleDateString()}
                </Text>
              )}
              {release.htmlUrl && (
                <Anchor href={release.htmlUrl} target="_blank" rel="noreferrer" size="xs">
                  View on GitHub
                </Anchor>
              )}
            </Group>
            {index === 0 ? (
              <InstantAction
                title={`Upgrade to ${release.version}?`}
                confirmLabel="Download and queue"
                run={() => upgradeTo(release.version)}
                trigger={({ onClick, loading }) => (
                  <Button onClick={onClick} loading={loading} disabled={isQueued || !release.imageExists}>
                    Upgrade to {release.version}
                  </Button>
                )}
              >
                The new version is downloaded now. That can take several minutes, without showing any progress. The
                upgrade is then queued, and starts when you commit it.
              </InstantAction>
            ) : (
              <Text size="xs" c="dimmed">
                Included in {status.releases[0].version}
              </Text>
            )}
          </Group>
          {index === 0 && !release.imageExists && (
            <Text size="xs" c="dimmed" mt="xs">
              The image of this release is not available yet. It is built after the release, so refresh in a few minutes.
            </Text>
          )}
          {release.body && (
            <Typography fz="sm" mt="sm" className="[&_ul]:list-disc [&_ol]:list-decimal">
              <ReactMarkdown components={markdownComponents}>{release.body}</ReactMarkdown>
            </Typography>
          )}
        </Paper>
      ))}
    </Stack>
  )
}

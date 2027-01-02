import { Group, Loader, Text } from '@mantine/core'
import { useRef } from 'react'
import { useWaitUntil, withTimeLimit } from '../hooks/useWaitUntil'
import { ApiError, isLostAnswer } from '../lib/api'
import { reloadPage } from '../lib/reloadPage'
import { getConfigTree } from '../lib/vyosApi'
import { hasOtherChanges, isCommitActive, isUpdateActive, type AppUpdate } from '../store/appUpdate'

// The new version answered about 1 second after the connection was lost.
const RELOAD_AFTER_MS = 30_000
const GIVE_UP_AFTER_MS = 120_000

const fetchConfig = async (path: string[]): Promise<unknown> =>
  (await withTimeLimit((signal) => getConfigTree(path, signal))).data

interface Props {
  update: AppUpdate
  /** The router has the new image. `complete` is whether it also has the
   * other changes of the commit, and `outdated` whether this page still comes
   * from the old version. */
  onActive: (update: AppUpdate, complete: boolean, outdated: boolean) => void
  onFailed: (message: string) => void
}

/** Waits until the new version of this app answers and has the new image. */
export default function AppUpdateBar({ update, onActive, onFailed }: Props) {
  const outdated = performance.timeOrigin < update.since
  const hasReloaded = useRef(false)

  useWaitUntil(update, {
    giveUpAfterMs: GIVE_UP_AFTER_MS,
    check: async () => {
      if (!isUpdateActive(update.changes, await fetchConfig(['container']))) return undefined
      return !hasOtherChanges(update.changes) || isCommitActive(update.changes, await fetchConfig([]))
    },
    onDone: (complete) => onActive(update, complete, outdated),
    onTooLate: (error) =>
      onFailed(
        error === undefined
          ? "The router doesn't have the new image. The change is still queued."
          : isLostAnswer(error)
            ? "The new version of this app doesn't answer. Reload the page, or go back on the command line of VyOS."
            : `Can't check whether the update is active: ${(error as ApiError).message}`,
      ),
    // The checks go on even then, because the user can cancel the reload.
    onUnreachable: () => {
      if (!outdated || hasReloaded.current || Date.now() - update.since <= RELOAD_AFTER_MS) return
      // A certificate that the browser doesn't trust looks the same as no
      // answer. Only opening the page shows the warning.
      hasReloaded.current = true
      reloadPage()
    },
  })

  return (
    <Group gap="sm" wrap="nowrap" role="status">
      <Loader size="sm" />
      <div>
        <Text fw={500}>Waiting for the new version of this app</Text>
        <Text size="sm" c="dimmed">
          This page continues by itself. If your browser then warns about the certificate, accept it as you did before.
          If it can't connect at all, the new version didn't start, and you need the command line of VyOS to go back.
        </Text>
      </div>
    </Group>
  )
}

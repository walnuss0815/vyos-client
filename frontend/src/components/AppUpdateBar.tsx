import { Group, Loader, Text } from '@mantine/core'
import { useEffect, useEffectEvent } from 'react'
import { ApiError, isLostAnswer } from '../lib/api'
import { reloadPage } from '../lib/reloadPage'
import { getConfigTree } from '../lib/vyosApi'
import { hasOtherChanges, isCommitActive, isUpdateActive, type AppUpdate } from '../store/appUpdate'

const POLL_MS = 2_000
const REQUEST_TIMEOUT_MS = 10_000
// The new version answered about 1 second after the connection was lost.
const RELOAD_AFTER_MS = 30_000
const GIVE_UP_AFTER_MS = 120_000

async function fetchConfig(path: string[]): Promise<unknown> {
  const request = new AbortController()
  const timeout = setTimeout(() => request.abort(), REQUEST_TIMEOUT_MS)
  try {
    return (await getConfigTree(path, request.signal)).data
  } finally {
    clearTimeout(timeout)
  }
}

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
  const active = useEffectEvent(onActive)
  const failed = useEffectEvent(onFailed)

  useEffect(() => {
    const outdated = performance.timeOrigin < update.since
    // Not `since`: accepting the certificate can take the user a while.
    const started = Date.now()
    let hasReloaded = false
    let timer: ReturnType<typeof setTimeout>
    let stopped = false

    async function poll() {
      let unreachable = false
      let complete: boolean | undefined
      let problem = "The router doesn't have the new image. The change is still queued."
      try {
        if (isUpdateActive(update.changes, await fetchConfig(['container']))) {
          complete = !hasOtherChanges(update.changes) || isCommitActive(update.changes, await fetchConfig([]))
        }
      } catch (err) {
        unreachable = !(err instanceof ApiError)
        problem = isLostAnswer(err)
          ? "The new version of this app doesn't answer. Reload the page, or go back on the command line of VyOS."
          : `Can't check whether the update is active: ${(err as ApiError).message}`
      }
      if (stopped) return
      if (complete !== undefined) {
        active(update, complete, outdated)
        return
      }
      if (Date.now() - started > GIVE_UP_AFTER_MS) {
        failed(problem)
        return
      }
      // Goes on even then, because the user can cancel the reload.
      timer = setTimeout(() => void poll(), POLL_MS)
      if (unreachable && outdated && !hasReloaded && Date.now() - update.since > RELOAD_AFTER_MS) {
        // A certificate that the browser doesn't trust looks the same as no
        // answer. Only opening the page shows the warning.
        hasReloaded = true
        reloadPage()
      }
    }

    timer = setTimeout(() => void poll(), POLL_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [update])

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

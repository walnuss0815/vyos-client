import type { QueryClient } from '@tanstack/react-query'
import { withTimeLimit } from '../hooks/useWaitUntil'
import { useVyosUpdateStore, type VyosRestart } from '../store/vyosUpdate'
import { getSystemImages, getSystemResources, type SystemImagesResponse } from './vyosApi'
import { uptimeSeconds } from './vyosVersions'

/** Two starts, and the longest time that VyOS waits before it goes back is 30
 * minutes, with the usual 5 or 10 in this limit. */
export const RESTART_LIMIT_MS = 20 * 60_000

/** The images of the router if it has started again since then. Both are durations,
 * so the clocks of router and browser can differ. */
export async function imagesAfterRestart({ to, since }: VyosRestart) {
  const list = await withTimeLimit((signal) => getSystemImages(signal))
  if (list.images.some(({ name, isRunning }) => name === to && isRunning)) return list
  const { uptime } = await withTimeLimit((signal) => getSystemResources(0, signal))
  const up = uptimeSeconds(uptime.uptime)
  return up !== undefined && up * 1000 < Date.now() - since ? list : undefined
}

/** Goes on to the result. The loaded list is from before the restart, and
 * loading it again can fail. */
export function showRestartResult(queryClient: QueryClient, restart: VyosRestart, list: SystemImagesResponse) {
  queryClient.setQueryData(['system-images'], list)
  void queryClient.invalidateQueries()
  useVyosUpdateStore.setState({ restart: { ...restart, done: true } })
}

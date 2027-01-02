import { useQuery } from '@tanstack/react-query'
import { getSystemImages } from '../lib/vyosApi'

export const INSTALL_MS = 3_000

/** VyOS releases installed on this router, and its last install. Not
 * configuration, so nothing here goes through the queue. They only change on their own
 * during an install, or when the caller says how often to look. Otherwise, whoever changes them loads
 * them again. */
export function useSystemImages(watchMs: number | false = false) {
  return useQuery({
    queryKey: ['system-images'],
    queryFn: ({ signal }) => getSystemImages(signal),
    refetchInterval: ({ state }) => (state.data?.install?.running ? INSTALL_MS : watchMs),
  })
}

/** Whether a restart would break an install. If the installer hangs, only a
 * restart ends it. */
export function useInstallBlocksRestart(): boolean {
  const install = useSystemImages().data?.install
  return install?.running === true && !install.error
}

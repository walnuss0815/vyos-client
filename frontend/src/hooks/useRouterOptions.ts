import { type QueryClient, queryOptions, useQuery } from '@tanstack/react-query'
import { useCallback, useEffect } from 'react'
import { hasOption, missingOption, type OptionTree } from '../lib/routerOptions'
import { getRouterOptions, type ConfigOp, type GenerateCommands, type SystemInfo } from '../lib/vyosApi'
import { systemInfoQuery } from './useSystemInfo'

/** How long pages wait for the options. The backend has them in memory. */
const MAX_WAIT_MS = 3000
/** Pages that open later ask again for a list that was missing. */
const RETRY_AFTER_MS = 10_000
/** An answer that is so new is from this visit. */
const FRESH_VERSION_MS = 5000

interface KnownOptions {
  /** The version of VyOS that the list belongs to. */
  version: string | undefined
  options: OptionTree | null
  generate?: GenerateCommands
  updateCheckSafe: boolean
}

/** Never fails: without a list, the app shows every option. */
async function loadOptions(client: QueryClient): Promise<KnownOptions> {
  const limit = new AbortController()
  const timer = setTimeout(() => limit.abort(), MAX_WAIT_MS)
  const tooLate = new Promise<never>((_, reject) => limit.signal.addEventListener('abort', reject))
  const load = async () => {
    // First, because only this tells the backend about an update of VyOS. Until
    // then, it answers with the list of the former version.
    const { version } = await client.fetchQuery({ ...systemInfoQuery, staleTime: FRESH_VERSION_MS })
    const { options, generate, updateCheckSafe = false } = await getRouterOptions(limit.signal)
    return { version, options, generate, updateCheckSafe }
  }
  try {
    return await Promise.race([load(), tooLate])
  } catch {
    return {
      version: client.getQueryData<SystemInfo>(systemInfoQuery.queryKey)?.version,
      options: null,
      updateCheckSafe: false,
    }
  } finally {
    clearTimeout(timer)
  }
}

const routerOptionsQuery = queryOptions({
  queryKey: ['router-options'],
  queryFn: ({ client }) => loadOptions(client),
  staleTime: ({ state }) => (state.data?.options && state.data.generate ? Infinity : RETRY_AFTER_MS),
})

/**
 * The options that this router has. `has` says yes to everything while they
 * aren't known. `loaded` tells that waiting for them is over, also if there is
 * no list, and stays true. `isCurrent` is false again while the options are
 * loaded after an update of VyOS.
 *
 * `missingIn` finds the option of a `set` that the router lacks.
 *
 * `generate` says which files for VPN clients VyOS can create. It is undefined
 * while that isn't known, and then nothing of them should show.
 *
 * `updateCheckSafe` is false unless the router's script for the automatic update
 * check is known to pass the update file's version as an argument, not as text
 * for a shell.
 *
 * They only change with an update of VyOS, so they are loaded again if there is
 * another version in the system info that the app gets anyway.
 */
export function useRouterOptions(): {
  has: (path: string[]) => boolean
  missingIn: (op: ConfigOp) => string[] | undefined
  generate: GenerateCommands | undefined
  loaded: boolean
  isCurrent: boolean
  updateCheckSafe: boolean
} {
  const { data, dataUpdatedAt, refetch } = useQuery(routerOptionsQuery)
  // Only watches it.
  const { data: info } = useQuery({ ...systemInfoQuery, enabled: false })
  const isOutdated = data !== undefined && info !== undefined && info.version !== data.version

  useEffect(() => {
    if (isOutdated) void refetch({ cancelRefetch: false })
  }, [isOutdated, dataUpdatedAt, refetch])

  const options = isOutdated ? null : data?.options
  const has = useCallback((path: string[]) => hasOption(options, path), [options])
  const missingIn = useCallback((op: ConfigOp) => missingOption(options, op), [options])
  return {
    has,
    missingIn,
    generate: isOutdated ? undefined : data?.generate,
    loaded: data !== undefined,
    isCurrent: data !== undefined && !isOutdated,
    updateCheckSafe: !isOutdated && data?.updateCheckSafe === true,
  }
}

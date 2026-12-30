import { useMemo } from 'react'
import { parseVrfs, vrfPath } from '../lib/interfaceParse'
import { useQueuedConfig } from './useQueuedConfig'

function useVrfs() {
  const { rows, loaded } = useQueuedConfig('vrf')
  const names = useMemo(
    () =>
      rows(parseVrfs, ({ name }) => vrfPath(name))
        .filter((vrf) => vrf.queued !== 'deleted')
        .map((vrf) => vrf.name),
    [rows],
  )
  return { names, loaded }
}

/** The VRFs that will exist after the commit. Empty if they can't be loaded. */
export const useVrfNames = (): string[] => useVrfs().names

/** What an option for a VRF accepts, with "default" for the router itself.
 * Undefined as long as it isn't known. */
export function useVrfChoices(): string[] | undefined {
  const { names, loaded } = useVrfs()
  return loaded ? ['default', ...names] : undefined
}

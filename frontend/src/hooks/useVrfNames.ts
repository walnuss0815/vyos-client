import { useMemo } from 'react'
import { parseVrfs, vrfPath } from '../lib/interfaceParse'
import { useQueuedConfig } from './useQueuedConfig'

/** The VRFs that will exist after the commit. Empty if they can't be loaded. */
export function useVrfNames(): string[] {
  const { rows } = useQueuedConfig('vrf')

  return useMemo(
    () =>
      rows(parseVrfs, ({ name }) => vrfPath(name))
        .filter((vrf) => vrf.queued !== 'deleted')
        .map((vrf) => vrf.name),
    [rows],
  )
}

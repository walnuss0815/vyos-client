import { child, childEntries } from '../lib/configTree'
import { keptEntries } from '../lib/formFields'
import { useQueuedConfig } from './useQueuedConfig'

/** The BFD profiles that will exist after the commit. All VRFs share them. */
export function useBfdProfiles(): string[] {
  const { rows } = useQueuedConfig('protocols')
  const profiles = rows(
    (protocols) => childEntries(child(protocols, 'bfd'), 'profile').map(([name]) => ({ name })),
    ({ name }) => ['protocols', 'bfd', 'profile', name],
  )
  return keptEntries(profiles).map(({ name }) => name)
}

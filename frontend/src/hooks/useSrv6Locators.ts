import { keptEntries } from '../lib/formFields'
import { locatorPath, parseLocators } from '../lib/segmentRoutingForm'
import { useQueuedConfig } from './useQueuedConfig'

/** The names of the SRv6 locators that will exist after the commit. All VRFs
 * share them. */
export function useSrv6Locators(): string[] {
  const { rows } = useQueuedConfig('protocols')
  return keptEntries(rows(parseLocators, ({ name }) => locatorPath(name))).map(({ name }) => name)
}

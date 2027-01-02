import { asString, child } from '../lib/configTree'
import { useQueuedConfig } from './useQueuedConfig'
import { useRouterOptions } from './useRouterOptions'

export const UPGRADE_FAILURE_PATH = ['system', 'option', 'reboot-on-upgrade-failure']

/** After how many minutes this router goes back to the old version by itself if a
 * new one can't load the configuration. Undefined if it doesn't. */
export function useUpgradeFailureMinutes() {
  const { node, loaded, isError } = useQueuedConfig('system')
  const { has } = useRouterOptions()
  const { minutes } = node(
    (value) => ({ minutes: asString(child(child(value, 'option'), 'reboot-on-upgrade-failure')) }),
    UPGRADE_FAILURE_PATH,
  ).committed
  return { minutes, loaded, isError, canBeSet: loaded && !minutes && has(UPGRADE_FAILURE_PATH) }
}

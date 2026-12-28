import type { SystemInfo } from './vyosApi'

/** The pages that exist only if this app was started with a setting. */
const SWITCHES: Record<string, 'fileBrowserEnabled' | 'selfUpgradeEnabled'> = {
  '/files': 'fileBrowserEnabled',
  '/system/upgrades': 'selfUpgradeEnabled',
}

/** Whether the menu, the tabs and the search may show a page. False until
 * `info` is loaded, so that nothing disappears again. */
export const isSwitchedOn = (address: string, info: SystemInfo | undefined) =>
  !(address in SWITCHES) || Boolean(info?.[SWITCHES[address]])

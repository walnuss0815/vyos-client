import { matchPath } from 'react-router-dom'
import type { SystemInfo } from './vyosApi'

/** The pages that exist only if this app was started with a setting. */
const SWITCHES: Record<string, 'fileBrowserEnabled' | 'selfUpgradeEnabled'> = {
  '/files': 'fileBrowserEnabled',
  '/system/upgrades': 'selfUpgradeEnabled',
}

/** The pages for an option that not every version of VyOS has. */
const OPTIONS: Record<string, string[]> = {
  '/service/stunnel': ['service', 'stunnel'],
  '/service/suricata': ['service', 'suricata'],
  '/service/dhcp-server/classes': ['service', 'dhcp-server', 'client-class'],
  '/protocols/more/traffic-engineering': ['protocols', 'traffic-engineering'],
  // Not `vpp`: until 2026.02, VyOS had an early VPP with its options in other places.
  '/system/vpp': ['interfaces', 'vpp'],
}

const keyOf = (address: string, pages: object) =>
  Object.keys(pages).find((path) => matchPath({ path, end: false }, address.replace(/[?#].*/, '')))

/** Whether there is a page at an address, or below one of these pages. Undefined
 * as long as `info` or `has`, which asks for an option of the router, isn't
 * known. Menus, lists and the search only show a page once this is true, so that
 * nothing disappears again. */
export function pageExists(
  address: string,
  info: SystemInfo | undefined,
  has: ((path: string[]) => boolean) | undefined,
): boolean | undefined {
  const option = keyOf(address, OPTIONS)
  if (option) return has?.(OPTIONS[option])
  const setting = keyOf(address, SWITCHES)
  return setting ? info && Boolean(info[SWITCHES[setting]]) : true
}

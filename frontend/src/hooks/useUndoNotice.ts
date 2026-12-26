import { useQuery } from '@tanstack/react-query'
import { getConfigTree } from '../lib/vyosApi'

const ACTION_PATH = ['system', 'config-management', 'commit-confirm', 'action']

const REBOOT = {
  text: "If you don't confirm, the router reboots with the last saved configuration. Earlier unsaved commits are lost too.",
  short: "If you don't confirm, the router reboots and all unsaved commits are lost.",
}
const RELOAD = {
  text: "If you don't confirm, VyOS restores the previous configuration without a reboot.",
  short: "If you don't confirm, VyOS restores the previous configuration without a reboot.",
}
const UNKNOWN = {
  text: "If you don't confirm, VyOS undoes the change. Unless configured otherwise, the router reboots for this.",
  short: "If you don't confirm, VyOS undoes the change, by default with a reboot.",
}

/** What this router does when a commit-confirm window runs out, as the
 * full text and a one-line version. Undefined until its setting has
 * been read. */
export function useUndoNotice() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['config-tree', ...ACTION_PATH],
    queryFn: () => getConfigTree(ACTION_PATH),
  })
  if (isPending) return undefined
  if (isError) return UNKNOWN
  // VyOS reboots by default, and the backend answers null for a path that isn't set.
  if (data.data === null || data.data === 'reboot') return REBOOT
  return data.data === 'reload' ? RELOAD : UNKNOWN
}

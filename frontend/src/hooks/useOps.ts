import { recordCompared } from '../lib/configOps'
import { hasFieldIn } from '../lib/formFields'
import type { ConfigOp } from '../lib/vyosApi'
import { useRouterOptions } from './useRouterOptions'

/** What a form queues, and which of its fields the router has. For a form with a
 * state of its own: SettingsForm, EntryDrawer and InterfaceForm do it themselves. */
export function useOps(toOps: () => ConfigOp[]) {
  const { has } = useRouterOptions()
  const { result: ops, compared } = recordCompared(toOps)
  return { ops, hasField: hasFieldIn(compared, has) }
}

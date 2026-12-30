import { useState } from 'react'
import { recordCompared } from '../lib/configOps'
import { hasFieldIn, withoutHidden } from '../lib/formFields'
import type { ConfigOp } from '../lib/vyosApi'
import { useRouterOptions } from './useRouterOptions'

/** Values of the form without those of hidden fields. `entry` are the values of an
 * existing entry, see withoutHidden. */
type Clean = <V extends object>(values: V, entry?: object) => V

/** What a form queues, and which of its fields the router has. For a form with a
 * state of its own: SettingsForm, EntryDrawer and InterfaceForm do it themselves.
 *
 * The options of the router can arrive while the form is open. `onOptions` then has
 * to clean the state, or it would queue what was entered in fields that are hidden
 * now. Only then: later input in a field that doesn't hide by mistake must not get
 * lost without a word. */
export function useOps(toOps: () => ConfigOp[], onOptions: (clean: Clean) => void) {
  const { has } = useRouterOptions()
  const { result: ops, compared } = recordCompared(toOps)
  const hasField = hasFieldIn(compared, has)

  const [seen, setSeen] = useState(() => has)
  if (has !== seen) {
    setSeen(() => has)
    onOptions((values, entry) => withoutHidden(values, hasField, entry))
  }
  return { ops, hasField }
}

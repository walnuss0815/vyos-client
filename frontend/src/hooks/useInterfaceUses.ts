import { interfaceUses } from '../lib/interfaceUses'
import { useUsesWarning } from './useUsesWarning'

/** `warning` is for the deletion of interfaces that something else will still
 * use after the commit, such as one and its VLANs. */
export function useInterfaceUses(): { warning: (...names: string[]) => string | undefined; loading: boolean } {
  const { warning, loading } = useUsesWarning()

  return {
    warning: (...names) => warning((config) => names.flatMap((name) => interfaceUses(config, name))),
    loading,
  }
}

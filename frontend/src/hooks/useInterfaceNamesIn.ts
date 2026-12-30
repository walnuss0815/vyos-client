import { asString, child } from '../lib/configTree'
import { interfaceNode } from '../lib/interfaceParse'
import { useInterfaceNames } from './useInterfaceNames'
import { useQueuedConfig } from './useQueuedConfig'

/** The interfaces of a VRF to suggest, or with '' those outside of any, and what
 * is wrong with one that VyOS doesn't accept for the VRF. */
export function useInterfaceNamesIn(vrf: string) {
  const all = useInterfaceNames()
  const { tree } = useQueuedConfig('interfaces').node((tree) => ({ tree }), ['interfaces'])
  const vrfOf = (name: string) => asString(child(interfaceNode(name, tree), 'vrf')) ?? ''

  return {
    names: all.filter((name) => vrfOf(name) === vrf),
    outsideError: (input: string) => {
      const name = input.trim()
      const isOutside = vrf && interfaceNode(name, tree) !== undefined && vrfOf(name) !== vrf
      return isOutside ? `${name} doesn't belong to VRF ${vrf}.` : undefined
    },
  }
}

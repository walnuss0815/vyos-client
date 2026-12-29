import { asArray, child } from '../lib/configTree'
import { interfaceNode, parseInterfaceNames } from '../lib/interfaceParse'
import { useQueuedConfig } from './useQueuedConfig'

/** The interfaces that will get their address with DHCP after the commit.
 * Undefined as long as it isn't known. */
export function useDhcpInterfaces(): string[] | undefined {
  const { node, loaded } = useQueuedConfig('interfaces')
  const { names } = node(
    (tree) => ({
      names: parseInterfaceNames(tree)
        .map(({ name }) => name)
        .filter((name) => asArray(child(interfaceNode(name, tree), 'address')).includes('dhcp')),
    }),
    ['interfaces'],
  )
  return loaded ? names : undefined
}

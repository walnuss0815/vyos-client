import type { InterfaceFormat } from '../lib/interfaceConfigForm'
import type { InterfaceOptions } from '../lib/interfaceOptions'
import { keptEntries } from '../lib/formFields'
import { interfacePath, parseInterfaces } from '../lib/interfaceParse'
import { useQueuedConfig } from './useQueuedConfig'

/** The interfaces of one type besides `name`, as they will be after the commit,
 * and the configuration of all types. */
export function useOtherInterfaces<V extends InterfaceOptions>(node: string, { parse }: InterfaceFormat<V>, name: string) {
  const config = useQueuedConfig('interfaces')
  const others = keptEntries(
    config.rows(
      (tree) => parseInterfaces(tree, node, parse),
      (iface) => interfacePath(node, iface.name),
    ),
  ).filter((iface) => iface.name !== name)
  return { others, tree: config.node((tree) => ({ tree }), ['interfaces']).tree, committed: config.data?.data }
}

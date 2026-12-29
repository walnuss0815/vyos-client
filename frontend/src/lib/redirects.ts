import { child } from './configTree'
import { interfaceNode, parseInterfaceNames } from './interfaceParse'

/** The interfaces and VLANs whose incoming traffic goes to `name`. */
export const redirectedTo = (name: string, interfaces: unknown): string[] =>
  parseInterfaceNames(interfaces)
    .map((iface) => iface.name)
    .filter((other) => child(interfaceNode(other, interfaces), 'redirect') === name)

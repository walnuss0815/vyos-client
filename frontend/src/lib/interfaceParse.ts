import { asArray, asString, child, isFlagPresent, isRecord } from './configTree'
import { newNameError } from './fieldChecks'
import type { Queued } from './queuedRows'
import { compareNames } from './sortable'

/** What a VLAN is in the configuration: a normal one, an outer VLAN for others
 * inside it (QinQ), or one of those. */
export type VlanType = 'vif' | 'vif-s' | 'vif-c'

export interface VlanId {
  /** The interface that has the VLAN. */
  parent: string
  /** The number, or both numbers for a VLAN in a VLAN: 100.200. */
  id: string
  type: VlanType
}

/** Where an interface, or a VLAN of one, is in the configuration. */
export const interfacePath = (node: string, name: string) => ['interfaces', node, name]
export function vlanPath(node: string, { parent, id, type }: VlanId): string[] {
  const [outer, inner] = id.split('.')
  return [...interfacePath(node, parent), ...(type === 'vif-c' ? ['vif-s', outer, type, inner] : [type, id])]
}

/** The interfaces below a node such as "bonding". */
export function parseInterfaces<V>(
  interfaces: unknown,
  node: string,
  parse: (raw: unknown) => V,
): (V & { name: string })[] {
  return entriesOf(child(interfaces, node))
    .map(([name, raw]) => ({ ...parse(raw), name }))
    .sort((a, b) => compareNames(a.name, b.name))
}

/** The VLANs of all interfaces below a node such as "bonding". */
export function parseVlans<V>(
  interfaces: unknown,
  node: string,
  parse: (raw: unknown) => V,
): (V & VlanId)[] {
  const read = (parent: string, type: VlanType, raw: unknown, outer = '') =>
    entriesOf(child(raw, type)).map(([id, vlan]) => ({ ...parse(vlan), parent, id: outer + id, type }))
  return entriesOf(child(interfaces, node))
    .flatMap(([parent, raw]) => [
      ...read(parent, 'vif', raw),
      ...read(parent, 'vif-s', raw),
      ...entriesOf(child(raw, 'vif-s')).flatMap(([outer, vlan]) => read(parent, 'vif-c', vlan, `${outer}.`)),
    ])
    .sort((a, b) => compareNames(a.id, b.id))
}

/** The first free name for a type whose names start with `prefix`. */
export function nextInterfaceName(prefix: string | undefined, interfaces: { name: string }[]): string {
  let number = 0
  while (interfaces.some(({ name }) => name === `${prefix}${number}`)) number++
  return `${prefix}${number}`
}

/** What is wrong with the name of a new interface. */
export function interfaceNameError(name: string, prefix: string, interfaces: Queued<{ name: string }>[]): string | undefined {
  if (name && !new RegExp(`^${prefix}\\d+$`).test(name)) return `Use "${prefix}" and a number, like ${prefix}0.`
  return newNameError(name, interfaces)
}

/** The interface `name` and all that it runs over: the parent of a VLAN, the
 * members of a bond or bridge, the interface below PPPoE or a tunnel, the
 * other end of a virtual cable, and what those run over. */
export function interfacesUnder(name: string, interfaces: unknown): string[] {
  const found = [name]
  // Also visits what is added on the way.
  for (const current of found) {
    const parent = current.includes('.') ? [current.slice(0, current.lastIndexOf('.'))] : []
    const members = ['bonding', 'bridge'].flatMap((node) => {
      const list = child(child(child(child(interfaces, node), current), 'member'), 'interface')
      return isRecord(list) ? Object.keys(list) : asArray(list)
    })
    const source = ['pppoe', 'tunnel', 'vxlan', 'macsec', 'pseudo-ethernet'].flatMap((node) =>
      asArray(child(child(child(interfaces, node), current), 'source-interface')),
    )
    const peer = asArray(child(child(child(interfaces, 'virtual-ethernet'), current), 'peer-name'))
    found.push(...[...parent, ...members, ...source, ...peer].filter((other) => !found.includes(other)))
  }
  return found
}

function entriesOf(node: unknown): [string, unknown][] {
  return isRecord(node) ? Object.entries(node) : []
}

// --- VRF -----------------------------------------------------------------------

/** A VRF instance. Everything else that VyOS has below it is routing. */
export interface Vrf {
  name: string
  table: string
}

export function vrfPath(name: string, ...rest: string[]): string[] {
  return ['vrf', 'name', name, ...rest]
}

export function parseVrfs(vrf: unknown): Vrf[] {
  return entriesOf(child(vrf, 'name'))
    .map(([name, raw]) => ({ name, table: asString(child(raw, 'table')) ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// --- names -----------------------------------------------------------------------

/** Every interface of any type, and its VLANs under the names they have on
 * the router: eth0.10, or eth0.100.200 for a VLAN in a VLAN. */
export function parseInterfaceNames(interfaces: unknown): { name: string; path: string[] }[] {
  if (!isRecord(interfaces)) return []
  return Object.entries(interfaces).flatMap(([type, root]) => namesBelow(root, ['interfaces', type]))
}

/** The node of an interface or VLAN with the name that it has on the router. */
export function interfaceNode(name: string, interfaces: unknown): unknown {
  const path = parseInterfaceNames(interfaces).find((other) => other.name === name)?.path
  return path?.slice(1).reduce(child, interfaces)
}

/** The interfaces that bring a default route with DHCP or PPPoE. */
export function defaultRouteInterfaces(interfaces: unknown): string[] {
  return parseInterfaceNames(interfaces)
    .filter(({ path }) => {
      const node = path.slice(1).reduce(child, interfaces)
      const isPppoe = path[1] === 'pppoe'
      const options = isPppoe ? node : child(node, 'dhcp-options')
      const asks = isPppoe || asArray(child(node, 'address')).includes('dhcp')
      return asks && !isFlagPresent(options, 'no-default-route') && !isFlagPresent(node, 'disable')
    })
    .map(({ name }) => name)
}

function namesBelow(root: unknown, path: string[], prefix = ''): { name: string; path: string[] }[] {
  if (!isRecord(root)) return []
  return Object.entries(root).flatMap(([key, raw]) => {
    const name = prefix + key
    const vlans = ['vif', 'vif-s', 'vif-c'].flatMap((type) =>
      namesBelow(child(raw, type), [...path, key, type], `${name}.`),
    )
    return [{ name, path: [...path, key] }, ...vlans]
  })
}

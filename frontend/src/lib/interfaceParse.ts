import { asArray, asString, child, isRecord } from './configTree'
import { newNameError } from './fieldChecks'
import type { Queued } from './queuedRows'
import { compareNames } from './sortable'

/** Where an interface, or a VLAN of one, is in the configuration. */
export const interfacePath = (node: string, name: string) => ['interfaces', node, name]
export const vlanPath = (node: string, { parent, id }: { parent: string; id: string }) => [
  ...interfacePath(node, parent),
  'vif',
  id,
]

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

/** The VLANs (`vif`) of all interfaces below a node such as "bonding". */
export function parseVlans<V>(
  interfaces: unknown,
  node: string,
  parse: (raw: unknown) => V,
): (V & { parent: string; id: string })[] {
  return entriesOf(child(interfaces, node))
    .flatMap(([parent, raw]) => entriesOf(child(raw, 'vif')).map(([id, vlan]) => ({ ...parse(vlan), parent, id })))
    .sort((a, b) => Number(a.id) - Number(b.id))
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
 * members of a bond or bridge, and what those run over. */
export function interfacesUnder(name: string, interfaces: unknown): string[] {
  const found = [name]
  // Also visits what is added on the way.
  for (const current of found) {
    const parent = current.includes('.') ? [current.slice(0, current.lastIndexOf('.'))] : []
    const members = ['bonding', 'bridge'].flatMap((node) => {
      const list = child(child(child(child(interfaces, node), current), 'member'), 'interface')
      return isRecord(list) ? Object.keys(list) : asArray(list)
    })
    found.push(...[...parent, ...members].filter((other) => !found.includes(other)))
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

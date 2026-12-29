import { asArray, childEntries, isRecord } from './configTree'
import { entryAt } from './searchEntries'

/** How messages call the part of the configuration at `path`, such as
 * "Firewall: Zone wan". */
export function titleOf(path: string[]): string {
  const entry = entryAt(path)
  return entry ? `${entry.group}: ${entry.title}` : path.join(' ')
}

/** Everything in the configuration that names the interface `name`, such as
 * "Firewall: Zone wan". */
export function interfaceUses(config: unknown, name: string): string[] {
  const uses = new Set<string>()
  // Firewall rules can match everything but an interface.
  const isName = (text: string) => text.replace(/^!/, '') === name

  function add(path: string[]) {
    uses.add(entryAt(path) ? titleOf(path) : path.filter((key) => !isName(key)).join(' '))
  }

  function walk(node: unknown, path: string[]) {
    if (!isRecord(node)) {
      if (path.at(-1) !== 'description' && asArray(node).some(isName)) add(path)
      return
    }
    for (const [key, value] of Object.entries(node)) {
      const isOwn = path.length === (path[1] === 'vpp' ? 3 : 2) && path[0] === 'interfaces' && key === name
      if (isOwn) continue
      // VyOS keeps this node when the last fixed ARP entry in it is deleted.
      const isLeftover = path.join(' ') === 'protocols static arp interface' && !childEntries(value, 'address').length
      if (isLeftover) continue
      if (isName(key)) add([...path, key])
      else walk(value, [...path, key])
    }
  }

  walk(config, [])
  return [...uses]
}

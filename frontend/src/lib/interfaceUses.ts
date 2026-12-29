import { asArray, isRecord } from './configTree'
import { entryAt } from './searchEntries'

/** Everything in the configuration that names the interface `name`, such as
 * "Firewall: Zone wan". */
export function interfaceUses(config: unknown, name: string): string[] {
  const uses = new Set<string>()
  // Firewall rules can match everything but an interface.
  const isName = (text: string) => text.replace(/^!/, '') === name

  function add(path: string[]) {
    const entry = entryAt(path)
    uses.add(entry ? `${entry.group}: ${entry.title}` : path.filter((key) => !isName(key)).join(' '))
  }

  function walk(node: unknown, path: string[]) {
    if (!isRecord(node)) {
      if (path.at(-1) !== 'description' && asArray(node).some(isName)) add(path)
      return
    }
    for (const [key, value] of Object.entries(node)) {
      const isOwn = path.length === (path[1] === 'vpp' ? 3 : 2) && path[0] === 'interfaces' && key === name
      if (isOwn) continue
      if (isName(key)) add([...path, key])
      else walk(value, [...path, key])
    }
  }

  walk(config, [])
  return [...uses]
}

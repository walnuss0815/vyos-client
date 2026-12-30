import { asArray, isRecord } from './configTree'
import { titleOf } from './interfaceUses'

const LEAVES = ['vrf', 'source-vrf']

/** Everything outside of the VRF `name` that uses it, such as
 * "Protocols: BFD peer 192.0.2.1". */
export function vrfUses(config: unknown, name: string): string[] {
  const uses = new Set<string>()

  function walk(node: unknown, path: string[]) {
    if (!isRecord(node)) {
      if (LEAVES.includes(path.at(-1)!) && asArray(node).includes(name)) uses.add(titleOf(path.slice(0, -1)))
      return
    }
    for (const [key, value] of Object.entries(node)) {
      const isOwn = path.length === 2 && path[0] === 'vrf' && key === name
      if (!isOwn) walk(value, [...path, key])
    }
  }

  walk(config, [])
  return [...uses]
}

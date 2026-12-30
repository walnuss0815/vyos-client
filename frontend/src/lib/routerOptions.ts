import type { ConfigOp } from './vyosApi'

/** The options below a node of the configuration by their name. A list has only
 * `*`, with what each of its entries has. */
export interface OptionTree {
  [name: string]: OptionTree
}

function find(options: OptionTree, path: string[]): OptionTree | undefined {
  let node = options
  for (const word of path) {
    // In a list, any word is the name of an entry, also `*`.
    const key = Object.hasOwn(node, '*') ? '*' : word
    // Not `in`, which also finds `constructor`.
    if (!Object.hasOwn(node, key)) return undefined
    node = node[key]
  }
  return node
}

/** Whether the router has the option at `path`, which has the names of list
 * entries, but no value: `interfaces ethernet eth0 mtu`. With a value behind an
 * option, the answer is no. Nodes, lists and their entries count as options.
 * Without a tree, nobody knows, and the answer is yes. */
export function hasOption(options: OptionTree | null | undefined, path: string[]): boolean {
  return !options || find(options, path) !== undefined
}

/** Like hasOption, but for the words of a `set` command: the last one can also
 * be the value, `interfaces ethernet eth0 mtu 1500`. It isn't checked. */
export function hasOptionOrValue(options: OptionTree | null | undefined, words: string[]): boolean {
  if (!options || find(options, words)) return true
  const parent = find(options, words.slice(0, -1))
  return parent !== undefined && Object.keys(parent).length === 0
}

/** The option that a `set` needs and the router lacks, without what comes behind
 * it, which can be a secret. */
export function missingOption(options: OptionTree | null | undefined, { op, path, value }: ConfigOp): string[] | undefined {
  const words = value === undefined ? path : [...path, value]
  if (op !== 'set' || hasOptionOrValue(options, words)) return undefined
  const end = path.findIndex((_, i) => !hasOption(options, path.slice(0, i + 1)))
  return end === -1 ? path : path.slice(0, end + 1)
}

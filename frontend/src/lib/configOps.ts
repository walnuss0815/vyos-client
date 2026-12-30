import { asArray, asString, child, isRecord } from './configTree'
import type { ConfigOp } from './vyosApi'

/** Diffs a multi-value leaf: `set` for each added value, then `delete`
 * of just the removed values (never the whole leaf). */
export function multiValueDiffOps(path: string[], oldValues: readonly string[], newValues: readonly string[]): ConfigOp[] {
  const oldSet = new Set(oldValues)
  const newSet = new Set(newValues)
  const ops: ConfigOp[] = []
  for (const value of newSet) {
    if (!oldSet.has(value)) ops.push({ op: 'set', path, value, additive: true })
  }
  for (const value of oldSet) {
    if (!newSet.has(value)) ops.push({ op: 'delete', path, value })
  }
  return ops
}

/** A password or key in a form: the new value, null to remove it, or
 * undefined to leave it as it is. */
export type Secret = string | null | undefined

/** What toOps compares, and where that is in the configuration. */
export interface ComparedValues {
  base: string[]
  values: object
  /** Not for a list of entries, which is at `base`. */
  paths?: Record<string, string[]>
}

let compared: ComparedValues[] | undefined

/** Also returns what fieldOps and entryOps were called with, so that a form
 * knows where each of its fields is written, see useOps. */
export function recordCompared<T>(toOps: () => T): { result: T; compared: ComparedValues[] } {
  const outer = compared
  const own: ComparedValues[] = []
  compared = own
  try {
    return { result: toOps(), compared: own }
  } finally {
    compared = outer
  }
}

type FieldValue = string | boolean | string[] | Secret

/** Where the fields of a form are in the configuration, relative to its
 * node. Lists of objects are left out, see entryOps. */
export type FieldPaths<V> = {
  [K in keyof V as NonNullable<V[K]> extends string | boolean | string[] ? K : never]-?: string[]
}

/** The form values at `paths` below `node`, the opposite of fieldOps. `blank`
 * tells what kind of value each field has. Secrets are left out. */
export function readFields<V extends object>(node: unknown, blank: V, paths: FieldPaths<V>): V {
  const values = Object.entries<string[]>(paths).map(([key, path]) => {
    const kind = (blank as Record<string, FieldValue>)[key]
    const raw = path.reduce(child, node)
    if (Array.isArray(kind)) return [key, asArray(raw)]
    if (typeof kind === 'boolean') return [key, raw !== undefined]
    return [key, kind === undefined ? undefined : (asString(raw) ?? '')]
  })
  return { ...blank, ...Object.fromEntries(values) }
}

/**
 * What to queue below `base` to turn the form values `before` into `after`:
 * nothing for fields that stay the same, and a `delete` for cleared ones.
 *
 * `nodes` are those that VyOS doesn't accept, or misunderstands, when they
 * are empty: they are deleted as a whole once none of their fields has a
 * value. Only list nodes whose options are all in the form.
 */
export function fieldOps<V extends object>(
  base: string[],
  before: V,
  after: V,
  paths: FieldPaths<V>,
  nodes: string[][] = [],
): ConfigOp[] {
  compared?.push({ base, values: after, paths })
  const fields = Object.entries<string[]>(paths).map(([key, path]) => ({
    path,
    before: trimmed((before as Record<string, FieldValue>)[key]),
    after: trimmed((after as Record<string, FieldValue>)[key]),
  }))
  const emptied = nodes
    .filter((node) => {
      const inside = fields.filter(({ path }) => isBelow(path, node))
      return inside.some((field) => !isEmpty(field.before)) && inside.every((field) => isEmpty(field.after))
    })
    .filter((node, _, all) => !all.some((other) => other !== node && isBelow(node, other)))

  return [
    ...fields
      .filter(({ path }) => !emptied.some((node) => isBelow(path, node)))
      .flatMap((field) => valueOps([...base, ...field.path], field.before, field.after)),
    ...emptied.map((node): ConfigOp => ({ op: 'delete', path: [...base, ...node] })),
  ]
}

export interface EntryOpsOptions<E, K extends keyof E> {
  /** The path of the list, without the entry's own name. */
  path: string[]
  /** The field with the entry's name or number. */
  id: K
  before: E[]
  after: E[]
  /** What an entry without any options looks like. */
  blank: Omit<E, K>
  fields: FieldPaths<Omit<E, K>>
  /** See fieldOps. */
  nodes?: string[][]
}

/** What to queue to turn one list of entries, each with a node of its own,
 * into another. Entries with the same id are the same entry, so options that
 * the form doesn't know stay as they are. */
export function entryOps<E extends object, K extends keyof E>({
  path,
  id,
  before,
  after,
  blank,
  fields,
  nodes,
}: EntryOpsOptions<E, K>): ConfigOp[] {
  compared?.push({ base: path, values: after })
  const idOf = (entry: E) => String(entry[id]).trim()
  const ids = after.map(idOf)

  return [
    ...before
      .filter((entry) => !ids.includes(idOf(entry)))
      .map((entry): ConfigOp => ({ op: 'delete', path: [...path, idOf(entry)] })),
    ...after.flatMap((entry) => {
      const base = [...path, idOf(entry)]
      const old = before.find((other) => idOf(other) === idOf(entry))
      const ops = fieldOps<Omit<E, K>>(base, old ?? blank, entry, fields, nodes)
      return !old && ops.length === 0 ? [{ op: 'set', path: base } satisfies ConfigOp] : ops
    }),
  ]
}

/** The entries of the list at `node`, the opposite of entryOps. */
export function readEntries<E extends object, K extends keyof E>(
  node: unknown,
  { id, blank, fields }: Pick<EntryOpsOptions<E, K>, 'id' | 'blank' | 'fields'>,
): E[] {
  return Object.entries(isRecord(node) ? node : {}).map(
    ([name, options]) => ({ [id]: name, ...readFields(options, blank, fields) }) as unknown as E,
  )
}

/** The names of the flags below a node, such as those of `modules`. */
export const readFlags = (node: unknown): string[] => (isRecord(node) ? Object.keys(node) : [])

/** What to queue to set only the flags `after` below the node at `path`, which
 * goes with its last flag. */
export function flagOps(path: string[], before: string[], after: string[]): ConfigOp[] {
  if (after.length === 0 && before.length > 0) return [{ op: 'delete', path }]
  return multiValueDiffOps(path, before, after).map(({ op, value = '' }) => ({ op, path: [...path, value] }))
}

function valueOps(path: string[], before: FieldValue, after: FieldValue): ConfigOp[] {
  if (Array.isArray(after)) return multiValueDiffOps(path, Array.isArray(before) ? before : [], after)
  if (after === before || after === undefined) return []
  if (after === true) return [{ op: 'set', path }]
  if (!after) return [{ op: 'delete', path }]
  return [{ op: 'set', path, value: after }]
}

function trimmed(value: FieldValue): FieldValue {
  return typeof value === 'string' ? value.trim() : value
}

/** A secret that is left as it is can have a value. */
function isEmpty(value: FieldValue): boolean {
  return value !== undefined && (Array.isArray(value) ? value.length === 0 : !value)
}

function isBelow(path: string[], node: string[]): boolean {
  return node.every((key, i) => path[i] === key)
}

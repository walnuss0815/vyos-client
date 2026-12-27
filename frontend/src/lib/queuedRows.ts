import type { PendingChange } from '../store/pendingChanges'
import { asArray, isRecord } from './configTree'
import { maskValue } from './masking'
import type { ConfigOp } from './vyosApi'

export type QueuedStatus = 'new' | 'changed' | 'deleted'

/** A list row and what the queued changes do to it, if anything. */
export type Queued<T> = T & { queued?: QueuedStatus }

interface QueuedRowsOptions<T> {
  /** The path `tree` was fetched from, such as ['vrf']. */
  root: string[]
  /** The committed configuration below `root`. */
  tree: unknown
  changes: PendingChange[]
  /** Reads the rows from a tree like `tree`. For a nested list, it also
   * finds the parent: a queued change can create that too. */
  parse: (tree: unknown) => Queued<T>[]
  /** The full config path of a row's own node. */
  path: (row: T) => string[]
}

/**
 * The rows of a list as they will be after the commit, in the order
 * `parse` returns them. Rows queued for deletion are still included, with
 * their committed values. Queued secrets are masked like committed ones.
 */
export function queuedRows<T>({ root, tree, changes, parse, path }: QueuedRowsOptions<T>): Queued<T>[] {
  const ops = changes.map((c) => c.op).filter((op) => op.path[0] === root[0])
  if (ops.length === 0) return parse(tree)

  const committed = root.reduceRight<unknown>((node, key) => ({ [key]: node }), tree)
  const after = ops.reduce(applyOp, committed)

  let shown = ops
    .map((op) => (op.value ? { ...op, value: maskValue(op.path, op.value) } : op))
    .reduce(applyOp, committed)
  for (const row of parse(tree)) {
    const node = get(committed, path(row))
    if (node !== undefined && get(after, path(row)) === undefined) shown = update(shown, path(row), () => node)
  }

  return parse(get(shown, root)).map((row) => {
    const before = get(committed, path(row))
    const now = get(after, path(row))
    if (before === undefined && now === undefined) return row
    if (before === undefined) return { ...row, queued: 'new' }
    if (now === undefined) return { ...row, queued: 'deleted' }
    return isSame(before, now) ? row : { ...row, queued: 'changed' }
  })
}

/** The queued changes to drop to take back the deletion of the row at
 * `path`, including what was queued together with it. */
export function changesDeleting(changes: PendingChange[], path: string[]): string[] {
  const lastSet = changes.findLastIndex((c) => c.op.op === 'set' && startsWith(fullPath(c.op), path))
  const groups = changes
    .slice(lastSet + 1)
    .filter((c) => c.op.op === 'delete' && startsWith(path, fullPath(c.op)))
    .map(groupOf)
  return changes.filter((c) => groups.includes(groupOf(c))).map((c) => c.id)
}

/** The queued changes to drop to get rid of the new row at `path`. Leaves
 * what was queued together with it, which can be the row's parent. */
export function changesBelow(changes: PendingChange[], path: string[]): string[] {
  return changes.filter((c) => startsWith(fullPath(c.op), path)).map((c) => c.id)
}

/** Changes with the same result were queued by one user action. */
export function groupOf(change: PendingChange): string {
  return change.group ?? change.id
}

function fullPath({ path, value }: ConfigOp): string[] {
  return value === undefined ? path : [...path, value]
}

function startsWith(path: string[], prefix: string[]): boolean {
  return prefix.every((key, i) => path[i] === key)
}

function applyOp(tree: unknown, { op, path, value, additive }: ConfigOp): unknown {
  if (op === 'comment') return tree
  if (op === 'set') {
    return update(tree, path, (node) => {
      if (value === undefined) return node ?? {}
      // A name given as the value: `set vrf name red`.
      if (isRecord(node)) return { ...node, [value]: get(node, [value]) ?? {} }
      if (!additive && !Array.isArray(node)) return value
      const values = asArray(node)
      return values.includes(value) ? node : [...values, value]
    })
  }
  if (get(tree, path) === undefined) return tree
  return update(tree, path, (node) => {
    if (value === undefined) return undefined
    if (isRecord(node)) return without(node, value)
    const values = asArray(node).filter((v) => v !== value)
    return values.length > 0 ? values : undefined
  })
}

// Names are chosen by the user, so `constructor` must not find Object's.
function get(tree: unknown, path: string[]): unknown {
  let node = tree
  for (const key of path) {
    if (!isRecord(node) || !Object.hasOwn(node, key)) return undefined
    node = node[key]
  }
  return node
}

/** A copy of `tree` with another node at `path`, or none for undefined. */
function update(tree: unknown, path: string[], change: (node: unknown) => unknown): unknown {
  if (path.length === 0) return change(tree)
  const [key, ...rest] = path
  const parent = isRecord(tree) ? tree : {}
  const node = update(get(parent, [key]), rest, change)
  return node === undefined ? without(parent, key) : { ...parent, [key]: node }
}

function without(node: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(node).filter(([k]) => k !== key))
}

// VyOS returns a list with one value like a single value.
function isSame(a: unknown, b: unknown): boolean {
  if (!isRecord(a) || !isRecord(b)) {
    return !isRecord(a) && !isRecord(b) && JSON.stringify(asArray(a)) === JSON.stringify(asArray(b))
  }
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && isSame(a[key], b[key]))
}
